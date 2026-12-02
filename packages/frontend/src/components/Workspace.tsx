import { Outlet, Link, useNavigate, useParams } from "@tanstack/solid-router";
import { Button } from "@ui-sdk/solid/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/solid/menu";
import { Tabs, TabsIndicator, TabsList, TabsTab } from "@ui-sdk/solid/tabs";
import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";

import { useConversations } from "../lib/queries";
import { storedTabIds, storeTabIds, withOpenTab } from "../lib/tabs";
import { m } from "../paraglide/messages.js";
import { ChevronDownIcon, PanelLeftOpenIcon, XIcon } from "./icons";
import { QueryBoundary } from "./QueryBoundary";
import { iconButton, popupContent } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

const maxVisibleTabs = 6;

// Matches the tab's min-w-28, the strip's gap-1 and the overflow trigger's w-14.
const tabMinWidth = 112;
const tabGap = 4;
const overflowTriggerWidth = 56;
const dragMinWidth = 16; // Matches min-w-4 on the drag region after the tabs.

function tabSlots(total: number, width: number | undefined) {
  if (width === undefined) return total;
  const available = width - dragMinWidth - tabGap;
  const fit = (space: number) => Math.floor((space + tabGap) / (tabMinWidth + tabGap));
  if (total <= Math.min(maxVisibleTabs, fit(available))) return total;
  return Math.max(1, Math.min(maxVisibleTabs, fit(available - overflowTriggerWidth - tabGap)));
}

export function Workspace(props: { onExpandSidebar: () => void }) {
  const params = useParams({ strict: false });
  const conversations = useConversations();
  const navigate = useNavigate();

  const [stripWidth, setStripWidth] = createSignal<number>();
  let strip: HTMLDivElement | undefined;
  onSettled(() => {
    const observer = new ResizeObserver(([entry]) => setStripWidth(entry!.contentRect.width));
    observer.observe(strip!);
    return () => observer.disconnect();
  });

  // Derived from the route, so the active conversation is open in the same update that shows it;
  // closing a tab writes the list, and the next derivation starts from that write.
  const [openTabIds, setOpenTabIds] = createSignal<string[]>((ids = storedTabIds()) => {
    const id = params().conversationId;
    if (!id) return ids;
    const total = ids.includes(id) ? ids.length : ids.length + 1;
    return withOpenTab(ids, id, tabSlots(total, stripWidth()));
  });
  createEffect(openTabIds, (ids) => storeTabIds(ids));

  const tabs = createMemo(() => {
    const byId = new Map(conversations.data.map((conversation) => [conversation.id, conversation]));
    return openTabIds().flatMap((id) => byId.get(id) ?? []);
  });

  const strips = createMemo(() => {
    const list = tabs();
    const shown = list.slice(0, tabSlots(list.length, stripWidth()));
    return { shown, hidden: list.filter((tab) => !shown.includes(tab)) };
  });

  function show(id: string) {
    return navigate({ to: "/conversations/$conversationId", params: { conversationId: id } });
  }

  // Leaves the active tab before closing it; closed first, the route would reopen it.
  async function close(id: string) {
    if (id === params().conversationId) {
      const list = tabs();
      const index = list.findIndex((tab) => tab.id === id);
      const next = list[index + 1] ?? list[index - 1];
      await (next ? show(next.id) : navigate({ to: "/" }));
    }
    setOpenTabIds((ids) => ids.filter((other) => other !== id));
  }

  return (
    <Tabs value={params().conversationId ?? null} class="flex h-full min-h-0 flex-col">
      {/* The expand button is pinned to the window right over the sidebar's collapse button and
          cross-fades with it, so the toggle never moves; the strip slides over in the padding. */}
      <header class="flex h-11 shrink-0 items-center pe-(--titlebar-inset-end) group-has-data-collapsed/layout:ps-[calc(var(--titlebar-sidebar-toggle-start)+(--spacing(7)))] group-data-toggling/layout:transition-[padding] group-data-toggling/layout:duration-300 group-data-toggling/layout:ease-out">
        <Button
          aria-label={m.expand_sidebar()}
          class={`${iconButton} hover:bg-muted fixed inset-s-(--titlebar-sidebar-toggle-start) top-2 hidden [app-region:no-drag] group-has-data-collapsed/layout:inline-flex group-data-toggling/layout:inline-flex group-data-[toggling=open]/layout:pointer-events-none group-data-[toggling=open]/layout:opacity-0 starting:opacity-0`}
          onClick={props.onExpandSidebar}
        >
          <PanelLeftOpenIcon class="size-4 shrink-0" />
        </Button>
        <div
          ref={(element) => (strip = element)}
          class="flex h-full min-w-0 flex-1 items-center gap-1 ps-5"
        >
          <QueryBoundary inline>
            {/* Reads the memo, not a <Show> accessor: when the last hidden tab leaves, the menu still
                reads the count while it tears down, and a stale accessor read throws. */}
            <Show when={strips().hidden.length > 0}>
              <Menu onAction={(id) => void show(id)}>
                <MenuTrigger
                  aria-label={m.more_open_conversations({ count: strips().hidden.length })}
                  class="group text-fg-muted hover:bg-surface/50 hover:text-fg data-open:bg-surface data-open:text-fg data-open:inset-ring-line animate-in fade-in-0 h-8 w-14 shrink-0 gap-1 rounded-lg border-0 bg-transparent px-0 text-xs font-medium tabular-nums transition [app-region:no-drag] data-open:shadow-xs data-open:inset-ring"
                >
                  +{strips().hidden.length}
                  <ChevronDownIcon class="size-3.5 shrink-0 transition-transform group-data-open:rotate-180" />
                </MenuTrigger>
                <MenuContent
                  align="start"
                  class={`${popupContent} w-64 max-w-[calc(100vw-1rem)] [app-region:no-drag]`}
                >
                  <For each={strips().hidden}>
                    {(conversation) => (
                      <MenuItem
                        value={conversation.id}
                        label={conversation.title ?? m.untitled_conversation()}
                        class="py-1.5"
                      >
                        <span class="line-clamp-2 wrap-break-word">
                          {conversation.title ?? m.untitled_conversation()}
                        </span>
                      </MenuItem>
                    )}
                  </For>
                </MenuContent>
              </Menu>
            </Show>
            <TabsList
              aria-label={m.open_conversations()}
              class="relative isolate flex min-w-0 gap-1 border-0 [app-region:no-drag]"
            >
              <For each={strips().shown}>
                {(conversation) => (
                  <div class="group animate-in fade-in-0 relative flex w-48 min-w-28 shrink duration-200">
                    <TitleTooltip
                      title={conversation.title ?? m.untitled_conversation()}
                      render={(tooltipProps) => (
                        <TabsTab
                          {...tooltipProps}
                          value={conversation.id}
                          render={(tabProps) => (
                            <Link
                              {...tabProps}
                              to="/conversations/$conversationId"
                              params={{ conversationId: conversation.id }}
                            />
                          )}
                        />
                      )}
                      aria-keyshortcuts="Delete"
                      onKeyDown={(event) => {
                        if (event.key === "Delete") void close(conversation.id);
                      }}
                      onMouseDown={(event) => {
                        if (event.button === 1) event.preventDefault();
                      }}
                      onAuxClick={(event) => {
                        if (event.button === 1) {
                          event.preventDefault();
                          void close(conversation.id);
                        }
                      }}
                      class="text-fg-muted hover:bg-surface/50 hover:text-fg data-selected:text-fg mb-0 h-8 w-full min-w-0 justify-start rounded-lg border-0 px-3 pe-8 no-underline transition-colors data-selected:font-medium data-selected:hover:bg-transparent"
                    />
                    {/* Mouse only: keyboard users close a tab with Delete. */}
                    <button
                      type="button"
                      tabindex="-1"
                      aria-hidden="true"
                      class="text-fg-muted hover:bg-muted hover:text-fg absolute inset-e-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded opacity-0 transition group-hover:opacity-100 group-has-data-selected:opacity-100 active:scale-90"
                      onClick={() => void close(conversation.id)}
                    >
                      <XIcon class="size-3.5 shrink-0" />
                    </button>
                  </div>
                )}
              </For>
              {/* Reaches down over the panel's top border (a centered h-8 tab in the h-11 header
                  leaves 6px, plus the 1px border) and flares into it, see .tab-indicator. */}
              <TabsIndicator class="tab-indicator absolute top-(--active-tab-top) left-(--active-tab-left) -z-10 h-[calc(var(--active-tab-height)+7px)] w-(--active-tab-width) transition-[left,width] duration-300 ease-out not-data-visible:hidden data-[activation-direction=none]:transition-none" />
            </TabsList>
          </QueryBoundary>
          {/* A native drag region can swallow clicks even below a fixed button. */}
          <div aria-hidden="true" class="h-full min-w-4 flex-1 [app-region:drag]" />
        </div>
      </header>

      <main class="border-line bg-surface min-h-0 flex-1 overflow-hidden rounded-xl border shadow-xs">
        {/* No TabsPanel: ui-sdk syncs `value` into its state in an effect, so a panel mounted
            with the tab it belongs to (a new conversation) would show up one flush late. */}
        <div class="scroll-fade-y h-full overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </Tabs>
  );
}
