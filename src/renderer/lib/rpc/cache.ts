import type { QueryClient } from "@tanstack/solid-query";

import type { RPC } from "./client";

// Deleting models nulls the references to them in the backend (conversations, the title model),
// so the caches drop them as well.
export function forgetModelsInCache(
  queryClient: QueryClient,
  rpc: RPC,
  removed: ReadonlySet<string>,
) {
  if (removed.size === 0) return;
  queryClient.setQueryData(rpc.conversations.list.queryKey(), (list) =>
    list?.map((conversation) =>
      conversation.modelId !== null && removed.has(conversation.modelId)
        ? { ...conversation, modelId: null }
        : conversation,
    ),
  );
  queryClient.setQueryData(rpc.settings.get.queryKey(), (settings) =>
    settings?.smallModelId != null && removed.has(settings.smallModelId)
      ? { ...settings, smallModelId: null }
      : settings,
  );
}
