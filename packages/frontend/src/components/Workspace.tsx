import { Outlet, Link, useNavigate, useParams } from "@tanstack/solid-router";
import { Button } from "@ui-sdk/solid/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/solid/menu";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs";
import { createEffect, createMemo, createSignal, For, Loading, onSettled, Show } from "solid-js";

import { m } from "../paraglide/messages.js";
import { useConversations } from "../queries";
import { closeTab, openTab, openTabIds } from "../tabs";
import { ChevronDownIcon, PanelLeftIcon, XIcon } from "./icons";
import { iconButton, popupContent } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

const maxVisibleTabs = 6;

// Matches the tab's min-w-28, the strip's gap-1 and the overflow trigger's w-14.
const tabMinWidth = 112;
const tabGap = 4;
const overflowTriggerWidth = 56;

function tabSlots(total: number, width: number | undefined) {
  if (width === undefined) return total;
  const fit = (space: number) => Math.floor((space + tabGap) / (tabMinWidth + tabGap));
  if (total <= Math.min(maxVisibleTabs, fit(width))) return total;
  return Math.max(1, Math.min(maxVisibleTabs, fit(width - overflowTriggerWidth - tabGap)));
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

  createEffect(
    () => {
      const id = params().conversationId;
      const ids = openTabIds();
      const total = id && !ids.includes(id) ? ids.length + 1 : ids.length;
      return { id, slots: tabSlots(total, stripWidth()) };
    },
    ({ id, slots }) => {
      if (id) openTab(id, slots);
    },
  );

  // The active conversation joins the strip before the effect above records it.
  const tabs = createMemo(() => {
    const active = params().conversationId;
    const ids = active && !openTabIds().includes(active) ? [...openTabIds(), active] : openTabIds();
    const byId = new Map(conversations.data.map((conversation) => [conversation.id, conversation]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  });

  const strips = createMemo(() => {
    const list = tabs();
    const slots = tabSlots(list.length, stripWidth());
    const shown = list.slice(0, slots);
    // Until the effect above moves the active tab into the last slot, it takes that slot here.
    const active = list.findIndex((tab) => tab.id === params().conversationId);
    if (active >= slots) shown[slots - 1] = list[active]!;
    return { shown, hidden: list.filter((tab) => !shown.includes(tab)) };
  });

  function show(id: string) {
    void navigate({ to: "/conversations/$conversationId", params: { conversationId: id } });
  }

  function close(id: string) {
    const list = tabs();
    const index = list.findIndex((tab) => tab.id === id);
    closeTab(id);
    if (id !== params().conversationId) return;

    const next = list[index + 1] ?? list[index - 1];
    if (next) show(next.id);
    else void navigate({ to: "/" });
  }

  return (
    <Tabs value={params().conversationId ?? null} class="flex h-full min-h-0 flex-col">
      <header class="flex h-11 shrink-0 items-center gap-2 pe-(--titlebar-inset-end) [app-region:drag] group-has-data-collapsed/layout:ps-[max(0px,calc(var(--titlebar-inset-start)-0.5rem))]">
        <Button
          aria-label={m.expand_sidebar()}
          class={`${iconButton} hover:bg-muted animate-in fade-in-0 hidden shrink-0 [app-region:no-drag] group-has-data-collapsed/layout:inline-flex`}
          onClick={props.onExpandSidebar}
        >
          <PanelLeftIcon />
        </Button>
        <div ref={(element) => (strip = element)} class="flex min-w-0 flex-1 items-center gap-1">
          <Loading>
            <Show when={strips().hidden.length}>
              {(count) => (
                <Menu onAction={(id) => show(id)}>
                  <MenuTrigger
                    aria-label={m.more_open_conversations({ count: count() })}
                    class="group text-fg-muted hover:bg-surface/50 hover:text-fg data-open:bg-surface data-open:text-fg data-open:ring-line animate-in fade-in-0 h-8 w-14 shrink-0 gap-1 rounded-lg border-0 bg-transparent px-0 text-xs font-medium tabular-nums transition [app-region:no-drag] data-open:shadow-xs data-open:ring-1"
                  >
                    +{count()}
                    <ChevronDownIcon class="size-3.5 transition-transform group-data-open:rotate-180" />
                  </MenuTrigger>
                  <MenuContent
                    align="start"
                    class={`${popupContent} w-64 max-w-[calc(100vw-1rem)] [app-region:no-drag]`}
                  >
                    <For each={strips().hidden}>
                      {(conversation) => (
                        <MenuItem value={conversation.id} class="py-1.5">
                          <span class="line-clamp-2 break-words">
                            {conversation.title ?? m.untitled_conversation()}
                          </span>
                        </MenuItem>
                      )}
                    </For>
                  </MenuContent>
                </Menu>
              )}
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
                        if (event.key === "Delete") close(conversation.id);
                      }}
                      onAuxClick={(event) => {
                        if (event.button === 1) close(conversation.id);
                      }}
                      class="text-fg-muted hover:bg-surface/50 hover:text-fg data-selected:text-fg mb-0 h-8 w-full min-w-0 justify-start rounded-lg border-0 px-3 pe-8 no-underline transition-colors data-selected:font-medium data-selected:hover:bg-transparent"
                    />
                    {/* Mouse only: keyboard users close a tab with Delete. */}
                    <button
                      type="button"
                      tabindex="-1"
                      aria-hidden="true"
                      class="text-fg-muted hover:bg-muted hover:text-fg absolute end-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded opacity-0 transition group-hover:opacity-100 group-has-data-selected:opacity-100 active:scale-90"
                      onClick={() => close(conversation.id)}
                    >
                      <XIcon class="size-3.5" />
                    </button>
                  </div>
                )}
              </For>
              <TabsIndicator class="bg-surface ring-line absolute top-(--active-tab-top) left-(--active-tab-left) -z-10 h-(--active-tab-height) w-(--active-tab-width) rounded-lg shadow-xs ring-1 transition-[left,width] duration-300 ease-out not-data-visible:hidden data-[activation-direction=none]:transition-none" />
            </TabsList>
          </Loading>
        </div>
      </header>

      <main class="border-line bg-surface min-h-0 flex-1 overflow-hidden rounded-xl border shadow-xs">
        <Loading>
          <For each={tabs()}>
            {(conversation) => (
              <TabsPanel value={conversation.id} class="h-full overflow-y-auto pt-0">
                <Outlet />
              </TabsPanel>
            )}
          </For>
          <Show when={!tabs().some((tab) => tab.id === params().conversationId)}>
            <div class="h-full overflow-y-auto">
              <Outlet />
            </div>
          </Show>
        </Loading>
      </main>
    </Tabs>
  );
}
