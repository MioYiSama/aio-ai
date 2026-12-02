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
import { PanelLeftCloseIcon } from "../components/icons";
import { SettingsDialog } from "../components/SettingsDialog";
import { Sidebar } from "../components/Sidebar";
import { iconButton } from "../components/styles";
import { Workspace } from "../components/Workspace";
import { m } from "../paraglide/messages.js";
import type { RPC } from "../rpc";

export const Route = createRootRouteWithContext<{ rpc: RPC }>()({
  head: () => ({ links: [{ rel: "icon", type: "image/svg+xml", href: logo }] }),
  component: RootComponent,
});

// The backend's data changes only through this client's mutations, which write their results into
// the cache, so cached data never goes stale. Refetching instead re-asks every reading query, and
// each re-ask supersedes that query's previous read: Solid reports them as abandoned flights.
const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });

function RootComponent() {
  const layout = createResizableController();
  let group: HTMLDivElement | undefined;
  let sidebar: HTMLDivElement | undefined;
  // Panels animate only when the sidebar collapses or opens at once, never while dragging or as the
  // window resizes. Meanwhile the sidebar keeps its open width and the panel clips it, so nothing reflows.
  const [toggle, setToggle] = createSignal<{ width: number; opening: boolean }>();

  return (
    <QueryClientProvider client={queryClient}>
      <HeadContent />
      <SettingsDialog />
      <Resizable
        ref={(element) => (group = element)}
        controller={layout}
        autoSaveId="aio-ai:layout"
        onLayoutChange={([size = 0], details) => {
          if (details.reason !== "collapse" && details.reason !== "imperative") return;
          // Runs before the panels move: an opening sidebar has only its target size, a closing one its width.
          const opening = size > 0;
          setToggle({
            width: opening ? (size / 100) * group!.clientWidth : sidebar!.offsetWidth,
            opening,
          });
        }}
        data-toggling={toggle() && (toggle()!.opening ? "open" : "close")}
        style={{ "--sidebar-width": `${toggle()?.width ?? 0}px` }}
        class="group/layout bg-canvas text-fg h-dvh min-h-0 rounded-none border-0 text-sm"
      >
        <ResizablePanel
          ref={(element) => (sidebar = element)}
          id="sidebar"
          defaultSize="256px"
          minSize="216px"
          maxSize="416px"
          collapsible
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget) setToggle(undefined);
          }}
          class="p-0 group-data-toggling/layout:transition-[flex-basis,opacity] group-data-toggling/layout:duration-300 group-data-toggling/layout:ease-out data-collapsed:opacity-0"
        >
          <div class="flex h-full min-w-full flex-col group-data-toggling/layout:w-(--sidebar-width)">
            <div class="flex h-11 shrink-0 items-center ps-(--titlebar-sidebar-toggle-start) pe-2">
              <Button
                aria-label={m.collapse_sidebar()}
                class={`${iconButton} hover:bg-muted [app-region:no-drag]`}
                onClick={() => layout.collapse("sidebar")}
              >
                <PanelLeftCloseIcon class="size-4 shrink-0" />
              </Button>
              <div aria-hidden="true" class="ms-1 h-full flex-1 [app-region:drag]" />
            </div>
            <Sidebar class="min-h-0 flex-1" />
          </div>
        </ResizablePanel>
        <ResizableHandle
          aria-label={m.resize_sidebar()}
          class="focus-visible:after:bg-accent w-0 bg-transparent shadow-none group-data-toggling/layout:hidden before:hidden after:absolute after:-inset-s-1 after:top-11 after:bottom-2 after:w-px"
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
