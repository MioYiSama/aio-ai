import { QueryClient } from "@tanstack/solid-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { Conversation } from "#main/types.ts";
import type { RPC } from "#renderer/lib/rpc/client.ts";

import { chatClient, chatClientCount, clearChatClients, generateTitle } from "./client";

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

describe("chat clients", () => {
  afterEach(() => {
    clearChatClients();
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
