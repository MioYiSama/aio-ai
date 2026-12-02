import type { Conversation } from "@aio-ai/backend/types";
import { QueryClient } from "@tanstack/solid-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { forgetModelsInCache } from "./cache";
import { chatClient, chatClientCount, clearChatClients, generateTitle } from "./chat";
import type { RPC } from "./rpc";

function makeFakeRpc(overrides: { generateTitle?: ReturnType<typeof vi.fn> } = {}): RPC {
  return {
    conversations: {
      list: { queryKey: () => ["conversations", "list"] },
      generateTitle: {
        call:
          overrides.generateTitle ??
          vi.fn(async ({ id }: { id: string }) => ({
            id,
            title: "Generated Title",
            projectId: null,
            modelId: "stale-model",
            reasoningEffort: "low" as const,
            createdAt: new Date(),
          })),
      },
    },
    settings: {
      get: { queryKey: () => ["settings", "get"] },
    },
    chat: {
      send: { call: vi.fn() },
    },
  } as unknown as RPC;
}

describe("queries cache mutations & chat client lifecycle", () => {
  afterEach(() => {
    clearChatClients();
  });

  it("forgetModelsInCache nulls matching conversation models and smallModelId", () => {
    const queryClient = new QueryClient();
    const rpc = makeFakeRpc();
    const now = new Date();
    const conversations: Conversation[] = [
      {
        id: "c1",
        title: "A",
        projectId: null,
        modelId: "m1",
        reasoningEffort: "medium",
        createdAt: now,
      },
      {
        id: "c2",
        title: "B",
        projectId: null,
        modelId: "m2",
        reasoningEffort: "high",
        createdAt: now,
      },
    ];
    queryClient.setQueryData(rpc.conversations.list.queryKey(), conversations);
    queryClient.setQueryData(rpc.settings.get.queryKey(), { smallModelId: "m1" });

    forgetModelsInCache(queryClient, rpc, new Set(["m1"]));

    const updatedConvos = queryClient.getQueryData<Conversation[]>(
      rpc.conversations.list.queryKey(),
    );
    expect(updatedConvos?.map((c) => c.modelId)).toEqual([null, "m2"]);
    expect(
      queryClient.getQueryData<{ smallModelId: string | null }>(rpc.settings.get.queryKey()),
    ).toEqual({
      smallModelId: null,
    });
  });

  it("generateTitle patches only title so newer modelId/reasoningEffort are preserved", async () => {
    const queryClient = new QueryClient();
    const rpc = makeFakeRpc();
    const now = new Date();
    queryClient.setQueryData(rpc.conversations.list.queryKey(), [
      {
        id: "c1",
        title: null,
        projectId: null,
        modelId: "new-model",
        reasoningEffort: "high",
        createdAt: now,
      },
    ]);

    await generateTitle("c1", { rpc, queryClient });

    const [updated] = queryClient.getQueryData<Conversation[]>(rpc.conversations.list.queryKey())!;
    expect(updated?.title).toBe("Generated Title");
    expect(updated?.modelId).toBe("new-model");
    expect(updated?.reasoningEffort).toBe("high");
  });

  it("evicts oldest idle ChatClients beyond the LRU cap", () => {
    const queryClient = new QueryClient();
    const rpc = makeFakeRpc();

    const first = chatClient("conv-0", [], { rpc, queryClient });
    for (let i = 1; i <= 25; i++) {
      chatClient(`conv-${i}`, [], { rpc, queryClient });
    }
    expect(chatClientCount()).toBe(20);

    // conv-0 was evicted, so asking for it creates a new instance.
    const recreated = chatClient("conv-0", [], { rpc, queryClient });
    expect(recreated).not.toBe(first);
  });
});
