import { createFileRoute } from "@tanstack/solid-router";
import { Button } from "@ui-sdk/solid/button";

import logo from "#assets/logo.svg";
import { PlusIcon } from "#renderer/components/icons.tsx";
import { pressable } from "#renderer/components/styles.ts";
import { useCreateConversation } from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

export const Route = createFileRoute("/")({
  component: RouteComponent,
});

function RouteComponent() {
  const createConversation = useCreateConversation();

  return (
    <div class="flex h-full flex-col items-center justify-center gap-6">
      <img
        src={logo}
        alt="AIO AI"
        class="animate-in fade-in-0 zoom-in-90 size-14 duration-500 ease-out"
      />
      <Button
        data-variant="solid"
        class={`${pressable} animate-in fade-in-0 slide-in-from-bottom-2 animation-duration-500 fill-mode-backwards [--tw-animation-delay:150ms]`}
        onClick={() => createConversation(null)}
      >
        <PlusIcon class="size-4 shrink-0" />
        {m.new_conversation()}
      </Button>
    </div>
  );
}
