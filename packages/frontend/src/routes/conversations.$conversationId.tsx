import { createFileRoute } from "@tanstack/solid-router";
import { createMemo, Loading, Show } from "solid-js";

import { ChatView } from "../components/ChatView";
import { m } from "../paraglide/messages.js";
import { useConversations } from "../queries";

export const Route = createFileRoute("/conversations/$conversationId")({
  component: RouteComponent,
  // Each conversation gets its own instance, so no local state carries over between tabs.
  remountDeps: ({ params }) => params.conversationId,
});

function RouteComponent() {
  const params = Route.useParams();
  const conversations = useConversations();
  const conversation = createMemo(() =>
    conversations.data.find((conversation) => conversation.id === params().conversationId),
  );

  return (
    <Loading>
      <Show
        when={conversation()}
        fallback={
          <div class="text-fg-muted animate-in fade-in-0 grid h-full place-items-center duration-300 ease-out">
            <p class="px-6 text-center text-balance wrap-break-word">
              {m.conversation_not_found()}
            </p>
          </div>
        }
      >
        {(conversation) => <ChatView conversation={conversation()} />}
      </Show>
    </Loading>
  );
}
