import {
  ChatClient,
  rpcStream,
  type ChatClientSnapshot,
  type UIMessage,
} from "@tanstack/ai-client";
import type { QueryClient } from "@tanstack/solid-query";
import { createMemo, from } from "solid-js";

import { extractMessageText } from "#main/shared.ts";
import type { RPC } from "#renderer/lib/rpc/client.ts";

export interface ChatDeps {
  rpc: RPC;
  queryClient: QueryClient;
}

const MAX_CLIENTS = 20;

// Keeps active and recently visited conversations alive across tab switches, while evicting
// oldest idle clients so long sessions do not retain every conversation's full history in RAM.
const clients = new Map<string, ChatClient>();
const generatingTitles = new Set<string>();

function evictIdleClients(keepId: string) {
  if (clients.size <= MAX_CLIENTS) return;
  for (const [id, client] of clients) {
    if (clients.size <= MAX_CLIENTS) break;
    if (id === keepId) continue;
    if (!client.getSnapshot().isLoading) {
      clients.delete(id);
    }
  }
}

export function evictChatClient(conversationId: string) {
  clients.delete(conversationId);
}

export function clearChatClients() {
  clients.clear();
  generatingTitles.clear();
}

export function chatClientCount() {
  return clients.size;
}

export function chatClient(
  conversationId: string,
  initialMessages: UIMessage[],
  deps: ChatDeps,
): ChatClient {
  let client = clients.get(conversationId);
  if (client) {
    // Refresh LRU order.
    clients.delete(conversationId);
    clients.set(conversationId, client);
    return client;
  }

  client = new ChatClient({
    threadId: conversationId,
    initialMessages,
    connection: rpcStream(async function* (messages, _data, signal) {
      const last = messages.at(-1);
      if (!last || !("parts" in last)) return;
      const text = extractMessageText(last, "");
      yield* await deps.rpc.chat.send.call(
        { conversationId, message: { id: last.id, text } },
        { signal },
      );
    }),
    onFinish: () => void generateTitle(conversationId, deps),
  });
  clients.set(conversationId, client);
  evictIdleClients(conversationId);
  return client;
}

export async function generateTitle(id: string, { rpc, queryClient }: ChatDeps) {
  if (generatingTitles.has(id)) return;
  const key = rpc.conversations.list.queryKey();
  const cached = queryClient.getQueryData(key)?.find((conversation) => conversation.id === id);
  if (cached?.title != null) return;
  generatingTitles.add(id);
  try {
    const conversation = await rpc.conversations.generateTitle.call({ id });
    if (conversation.title === null) return;
    // Patch only `title` so newer local modelId / reasoningEffort updates are never overwritten.
    queryClient.setQueryData(key, (list) =>
      list?.map((other) =>
        other.id === conversation.id ? { ...other, title: conversation.title } : other,
      ),
    );
  } catch (error) {
    // The conversation keeps its placeholder title.
    console.warn("Couldn't generate a title", error);
  } finally {
    generatingTitles.delete(id);
  }
}

export function useChatSnapshot(client: () => ChatClient) {
  return createMemo(() => {
    const current = client();
    // subscribeSnapshot doesn't call back on subscribe, so the current snapshot goes first.
    // Coalesce high-frequency streaming token updates to at most one Solid update per frame,
    // while flushing state transitions (isLoading / error) immediately.
    return from<ChatClientSnapshot>((next) => {
      let lastSnapshot = current.getSnapshot();
      let frameId: number | undefined;
      next(lastSnapshot);

      const flush = () => {
        frameId = undefined;
        const latest = current.getSnapshot();
        lastSnapshot = latest;
        next(latest);
      };

      const unsubscribe = current.subscribeSnapshot(() => {
        const latest = current.getSnapshot();
        const stateChanged =
          latest.isLoading !== lastSnapshot.isLoading || latest.error !== lastSnapshot.error;
        if (stateChanged || typeof requestAnimationFrame !== "function") {
          if (frameId !== undefined) cancelAnimationFrame(frameId);
          flush();
          return;
        }
        if (frameId === undefined) {
          frameId = requestAnimationFrame(flush);
        }
      });

      return () => {
        if (frameId !== undefined) cancelAnimationFrame(frameId);
        unsubscribe();
      };
    });
  });
}
