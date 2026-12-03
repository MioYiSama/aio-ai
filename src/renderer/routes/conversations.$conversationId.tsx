import { createFileRoute } from "@tanstack/solid-router";
import { createMemo, Show } from "solid-js";

import { ChatView } from "#renderer/components/ChatView.tsx";
import { QueryBoundary } from "#renderer/components/QueryBoundary.tsx";
import { useConversations } from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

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
    <QueryBoundary>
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
    </QueryBoundary>
  );
}
