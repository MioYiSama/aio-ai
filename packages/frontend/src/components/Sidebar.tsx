import type { JSX } from "@solidjs/web";
import { Link } from "@tanstack/solid-router";
import { Button } from "@ui-sdk/solid/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/solid/scroll-area";
import { createSignal, For, Loading } from "solid-js";

import { m } from "../paraglide/messages.js";
import { useConversations, useCreateConversation, useProjects } from "../queries";
import { ChevronDownIcon, FolderIcon, FolderOpenIcon, PlusIcon, StoreIcon } from "./icons";
import { NewProjectDialog } from "./NewProjectDialog";
import { SettingsDialog } from "./SettingsDialog";
import { collapsiblePanel, iconButton, sidebarButton } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

const closedSectionsKey = "aio-ai:closed-sections";

const [closedSections, setClosedSections] = createSignal<string[]>(
  JSON.parse(localStorage.getItem(closedSectionsKey) ?? "[]"),
);

function setSectionOpen(id: string, open: boolean) {
  setClosedSections((ids) => {
    const next = open ? ids.filter((other) => other !== id) : [...ids, id];
    localStorage.setItem(closedSectionsKey, JSON.stringify(next));
    return next;
  });
}

export function Sidebar(props: { class?: string }) {
  const conversations = useConversations();
  const projects = useProjects();
  const createConversation = useCreateConversation();

  return (
    <aside class={["flex min-w-50 flex-col gap-4 px-2 pb-2", props.class]}>
      <Link to="/marketplace" class={`${sidebarButton} data-[status=active]:border-accent`}>
        <StoreIcon class="text-fg-muted size-4 shrink-0" />
        <span class="truncate">{m.marketplace()}</span>
      </Link>

      <ScrollArea class="relative -mx-2 min-h-0 flex-1 rounded-none border-0">
        <ScrollAreaViewport>
          <ScrollAreaContent class="space-y-4 px-2 py-0.5">
            <SidebarSection
              id="conversations"
              title={m.conversations()}
              action={
                <Button
                  aria-label={m.new_conversation()}
                  class={iconButton}
                  onClick={() => createConversation(null)}
                >
                  <PlusIcon class="size-4 shrink-0" />
                </Button>
              }
            >
              <Loading>
                <ul>
                  <For
                    each={conversations.data.filter(
                      (conversation) => conversation.projectId === null,
                    )}
                  >
                    {(conversation) => (
                      <li>
                        <ConversationLink id={conversation.id} title={conversation.title} />
                      </li>
                    )}
                  </For>
                </ul>
              </Loading>
            </SidebarSection>

            <SidebarSection id="projects" title={m.projects()} action={<NewProjectDialog />}>
              <Loading>
                <ul>
                  <For each={projects.data}>
                    {(project) => (
                      <li>
                        <Collapsible>
                          <div class="group relative">
                            <TitleTooltip
                              title={project.name}
                              icon={
                                <>
                                  <FolderIcon class="text-fg-muted size-4 shrink-0 group-data-open/project:hidden" />
                                  <FolderOpenIcon class="text-fg-muted hidden size-4 shrink-0 group-data-open/project:block" />
                                </>
                              }
                              render={(tooltipProps) => <CollapsibleTrigger {...tooltipProps} />}
                              class="group/project text-fg hover:bg-muted h-8 min-h-0 w-full justify-start gap-2 rounded-md px-2 pe-8 font-normal transition-colors"
                            />
                            <Button
                              aria-label={m.new_conversation_in_project({ project: project.name })}
                              class={`${iconButton} absolute inset-y-0.5 inset-e-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
                              onClick={() => createConversation(project.id)}
                            >
                              <PlusIcon class="size-4 shrink-0" />
                            </Button>
                          </div>
                          <CollapsiblePanel class={collapsiblePanel}>
                            <ul class="ps-6">
                              <For
                                each={conversations.data.filter(
                                  (conversation) => conversation.projectId === project.id,
                                )}
                              >
                                {(conversation) => (
                                  <li>
                                    <ConversationLink
                                      id={conversation.id}
                                      title={conversation.title}
                                    />
                                  </li>
                                )}
                              </For>
                            </ul>
                          </CollapsiblePanel>
                        </Collapsible>
                      </li>
                    )}
                  </For>
                </ul>
              </Loading>
            </SidebarSection>
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <div class="from-canvas pointer-events-none absolute inset-x-0 top-0 h-[min(1.5rem,var(--scroll-area-overflow-y-start))] bg-linear-to-b to-transparent [--scroll-area-overflow-y-start:inherit]" />
        <div class="from-canvas pointer-events-none absolute inset-x-0 bottom-0 h-[min(1.5rem,var(--scroll-area-overflow-y-end))] bg-linear-to-t to-transparent [--scroll-area-overflow-y-end:inherit]" />
        <ScrollAreaScrollbar class="w-2 p-0.5">
          <ScrollAreaThumb class="bg-line-strong/50" />
        </ScrollAreaScrollbar>
      </ScrollArea>

      <SettingsDialog />
    </aside>
  );
}

function SidebarSection(props: {
  id: string;
  title: string;
  action: JSX.Element;
  children: JSX.Element;
}) {
  const headingId = () => `sidebar-${props.id}`;

  return (
    <section aria-labelledby={headingId()}>
      <Collapsible
        open={!closedSections().includes(props.id)}
        onOpenChange={(open) => setSectionOpen(props.id, open)}
      >
        <div class="mb-1 flex h-7 items-center justify-between gap-2">
          <h2 id={headingId()} class="min-w-0">
            <CollapsibleTrigger class="group/section text-fg-muted hover:text-fg h-7 min-h-0 max-w-full gap-1 rounded-md px-2 text-xs font-medium transition-colors">
              <span class="truncate">{props.title}</span>
              <ChevronDownIcon class="size-3 shrink-0 opacity-0 transition group-hover/section:opacity-100 group-focus-visible/section:opacity-100 group-data-closed/section:-rotate-90 group-data-closed/section:opacity-100" />
            </CollapsibleTrigger>
          </h2>
          {props.action}
        </div>
        <CollapsiblePanel class={collapsiblePanel}>{props.children}</CollapsiblePanel>
      </Collapsible>
    </section>
  );
}

function ConversationLink(props: { id: string; title: string | null }) {
  return (
    <TitleTooltip
      title={props.title ?? m.untitled_conversation()}
      render={(tooltipProps) => (
        <Link
          {...tooltipProps}
          to="/conversations/$conversationId"
          params={{ conversationId: props.id }}
        />
      )}
      class="text-fg-muted hover:bg-muted hover:text-fg animate-in fade-in-0 data-[status=active]:bg-muted data-[status=active]:text-fg flex h-8 w-full min-w-0 items-center justify-start rounded-md border-0 bg-transparent px-2 font-normal no-underline transition-colors duration-200 data-[status=active]:font-medium"
    />
  );
}
