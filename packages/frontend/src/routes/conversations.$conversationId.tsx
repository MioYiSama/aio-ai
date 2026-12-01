import { createFileRoute } from "@tanstack/solid-router";
import { Loading } from "solid-js";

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

  return (
    <div class="text-fg-muted animate-in fade-in-0 grid h-full place-items-center duration-300 ease-out">
      <Loading>
        <p class="px-6 text-center text-balance wrap-break-word">
          {conversations.data.some((conversation) => conversation.id === params().conversationId)
            ? m.no_messages()
            : m.conversation_not_found()}
        </p>
      </Loading>
    </div>
  );
}
