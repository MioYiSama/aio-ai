import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { HeadContent, createRootRouteWithContext } from "@tanstack/solid-router";
import { Button } from "@ui-sdk/solid/button";
import {
  createResizableController,
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "@ui-sdk/solid/resizable";
import { createSignal } from "solid-js";

import logo from "../../../../assets/logo.svg";
import { PanelLeftIcon } from "../components/icons";
import { Sidebar } from "../components/Sidebar";
import { iconButton } from "../components/styles";
import { Workspace } from "../components/Workspace";
import { m } from "../paraglide/messages.js";
import type { RPC } from "../rpc";

export const Route = createRootRouteWithContext<{ rpc: RPC }>()({
  head: () => ({ links: [{ rel: "icon", type: "image/svg+xml", href: logo }] }),
  component: RootComponent,
});

const queryClient = new QueryClient();

function RootComponent() {
  const layout = createResizableController();
  // Panels animate only when the sidebar collapses or opens at once, never while dragging or as the window resizes.
  const [toggling, setToggling] = createSignal(false);

  return (
    <QueryClientProvider client={queryClient}>
      <HeadContent />
      <Resizable
        controller={layout}
        autoSaveId="aio-ai:layout"
        onLayoutChange={(_, details) => {
          if (details.reason === "collapse" || details.reason === "imperative") setToggling(true);
        }}
        data-toggling={toggling() ? "" : undefined}
        class="group/layout bg-canvas text-fg h-dvh min-h-0 rounded-none border-0 text-sm"
      >
        <ResizablePanel
          id="sidebar"
          defaultSize="256px"
          minSize="216px"
          maxSize="416px"
          collapsible
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget) setToggling(false);
          }}
          class="flex flex-col p-0 group-data-toggling/layout:transition-[flex-basis,opacity] group-data-toggling/layout:duration-300 group-data-toggling/layout:ease-out data-collapsed:opacity-0"
        >
          <div class="flex h-11 shrink-0 items-center justify-end ps-[max(--spacing(2),var(--titlebar-inset-start))] pe-2 [app-region:drag]">
            <Button
              aria-label={m.collapse_sidebar()}
              class={`${iconButton} hover:bg-muted [app-region:no-drag]`}
              onClick={() => layout.collapse("sidebar")}
            >
              <PanelLeftIcon />
            </Button>
          </div>
          <Sidebar class="min-h-0 flex-1" />
        </ResizablePanel>
        <ResizableHandle
          aria-label={m.resize_sidebar()}
          class="focus-visible:after:bg-accent data-dragging:after:bg-accent data-hovering:after:bg-line-strong w-0 bg-transparent shadow-none after:absolute after:-start-1 after:top-11 after:bottom-2 after:w-px after:transition-colors"
        />
        <ResizablePanel
          id="workspace"
          minSize="400px"
          class="p-0 pe-2 pb-2 group-has-data-collapsed/layout:ps-2 group-data-toggling/layout:transition-[flex-basis,padding] group-data-toggling/layout:duration-300 group-data-toggling/layout:ease-out"
        >
          <Workspace onExpandSidebar={() => layout.expand("sidebar")} />
        </ResizablePanel>
      </Resizable>
    </QueryClientProvider>
  );
}
