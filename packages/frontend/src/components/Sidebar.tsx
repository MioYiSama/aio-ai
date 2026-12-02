import type { Conversation } from "@aio-ai/backend/types";
import type { JSX } from "@solidjs/web";
import { Link } from "@tanstack/solid-router";
import { Button } from "@ui-sdk/solid/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import { createMemo, createSignal, For } from "solid-js";

import { useConversations, useCreateConversation, useProjects } from "../lib/queries";
import { readStringArray, writeStorageJson } from "../lib/storage";
import { m } from "../paraglide/messages.js";
import { ChevronDownIcon, FolderIcon, FolderOpenIcon, PlusIcon, StoreIcon } from "./icons";
import { NewProjectDialog } from "./NewProjectDialog";
import { QueryBoundary } from "./QueryBoundary";
import { collapsiblePanel, iconButton, sidebarButton } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

const closedSectionsKey = "aio-ai:closed-sections";

const [closedSections, setClosedSections] = createSignal<string[]>(
  typeof localStorage === "undefined" ? [] : readStringArray(localStorage, closedSectionsKey),
);

function setSectionOpen(id: string, open: boolean) {
  setClosedSections((ids) => {
    const next = open ? ids.filter((other) => other !== id) : [...ids, id];
    if (typeof localStorage !== "undefined") {
      writeStorageJson(localStorage, closedSectionsKey, next);
    }
    return next;
  });
}

export function Sidebar(props: { class?: string }) {
  const conversations = useConversations();
  const projects = useProjects();
  const createConversation = useCreateConversation();

  const groupedConversations = createMemo(() => {
    const root: Conversation[] = [];
    const byProject = new Map<string, Conversation[]>();
    for (const conversation of conversations.data) {
      if (conversation.projectId === null) {
        root.push(conversation);
      } else {
        const list = byProject.get(conversation.projectId);
        if (list) list.push(conversation);
        else byProject.set(conversation.projectId, [conversation]);
      }
    }
    return { root, byProject };
  });

  return (
    <aside class={["flex min-w-50 flex-col gap-4 px-2 pb-2", props.class]}>
      <Link to="/marketplace" class={`${sidebarButton} data-[status=active]:border-accent`}>
        <StoreIcon class="text-fg-muted size-4 shrink-0" />
        <span class="truncate">{m.marketplace()}</span>
      </Link>

      <div class="scroll-fade-y -mx-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-2 py-0.5">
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
          <QueryBoundary>
            <ul>
              <For each={groupedConversations().root}>
                {(conversation) => (
                  <li>
                    <ConversationLink id={conversation.id} title={conversation.title} />
                  </li>
                )}
              </For>
            </ul>
          </QueryBoundary>
        </SidebarSection>

        <SidebarSection id="projects" title={m.projects()} action={<NewProjectDialog />}>
          <QueryBoundary>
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
                          <For each={groupedConversations().byProject.get(project.id) ?? []}>
                            {(conversation) => (
                              <li>
                                <ConversationLink id={conversation.id} title={conversation.title} />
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
          </QueryBoundary>
        </SidebarSection>
      </div>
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
