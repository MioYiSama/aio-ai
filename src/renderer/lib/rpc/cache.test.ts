import { QueryClient } from "@tanstack/solid-query";
import { describe, expect, it } from "vite-plus/test";

import type { Conversation } from "#main/types.ts";

import { forgetModelsInCache } from "./cache";
import type { RPC } from "./client";

const rpc = {
  conversations: { list: { queryKey: () => ["conversations", "list"] } },
  settings: { get: { queryKey: () => ["settings", "get"] } },
} as unknown as RPC;

describe("forgetModelsInCache", () => {
  it("forgetModelsInCache nulls matching conversation models and smallModelId", () => {
    const queryClient = new QueryClient();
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
});
