import {
  ChatClient,
  rpcStream,
  type ChatClientSnapshot,
  type UIMessage,
} from "@tanstack/ai-client";
import type { QueryClient } from "@tanstack/solid-query";
import { createMemo, from } from "solid-js";

import type { RPC } from "./rpc";

interface ChatDeps {
  rpc: RPC;
  queryClient: QueryClient;
}

// One client per conversation for the whole app session, so a reply keeps streaming while its
// conversation is not on screen.
const clients = new Map<string, ChatClient>();

export function chatClient(
  conversationId: string,
  initialMessages: UIMessage[],
  deps: ChatDeps,
): ChatClient {
  let client = clients.get(conversationId);
  if (client) return client;

  client = new ChatClient({
    threadId: conversationId,
    initialMessages,
    connection: rpcStream(async function* (messages, _data, signal) {
      const last = messages.at(-1);
      if (!last || !("parts" in last)) return;
      const text = last.parts
        .flatMap((part) => (part.type === "text" ? [part.content] : []))
        .join("");
      yield* await deps.rpc.chat.send.call(
        { conversationId, message: { id: last.id, text } },
        { signal },
      );
    }),
    onFinish: () => void generateTitle(conversationId, deps),
  });
  clients.set(conversationId, client);
  return client;
}

async function generateTitle(id: string, { rpc, queryClient }: ChatDeps) {
  const key = rpc.conversations.list.queryKey();
  const cached = queryClient.getQueryData(key)?.find((conversation) => conversation.id === id);
  if (cached?.title != null) return;
  try {
    const conversation = await rpc.conversations.generateTitle.call({ id });
    queryClient.setQueryData(key, (list) =>
      list?.map((other) => (other.id === conversation.id ? conversation : other)),
    );
  } catch (error) {
    // The conversation keeps its placeholder title.
    console.warn("Couldn't generate a title", error);
  }
}

export function useChatSnapshot(client: () => ChatClient) {
  return createMemo(() => {
    const current = client();
    // subscribeSnapshot doesn't call back on subscribe, so the current snapshot goes first.
    return from<ChatClientSnapshot>((next) => {
      next(current.getSnapshot());
      return current.subscribeSnapshot(() => next(current.getSnapshot()));
    });
  });
}
