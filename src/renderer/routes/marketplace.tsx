import { createFileRoute } from "@tanstack/solid-router";

import { m } from "#renderer/paraglide/messages.js";

export const Route = createFileRoute("/marketplace")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <div class="animate-in fade-in-0 slide-in-from-bottom-1 p-6 duration-300 ease-out">
      <h1 class="text-lg font-semibold">{m.marketplace()}</h1>
    </div>
  );
}
