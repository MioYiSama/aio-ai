import type { JSX } from "@solidjs/web";
import { createFormatForAria, useAppHotkeys } from "@tanstack/solid-hotkeys";
import { Link } from "@tanstack/solid-router";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/solid/alert-dialog";
import { Button } from "@ui-sdk/solid/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import { Input } from "@ui-sdk/solid/input";
import {
  createMenuController,
  Menu,
  MenuContent,
  MenuContextTrigger,
  type MenuController,
  MenuItem,
  MenuItemIcon,
  MenuTrigger,
} from "@ui-sdk/solid/menu";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";

import type { Conversation } from "#main/types.ts";
import { readStringArray, writeStorageJson } from "#renderer/lib/prefs/storage.ts";
import {
  useConversations,
  useCreateConversation,
  useCreateProject,
  useProjects,
  useRemoveConversation,
  useUpdateConversation,
} from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

import {
  ChevronDownIcon,
  EllipsisIcon,
  FolderIcon,
  FolderOpenIcon,
  PencilIcon,
  PlusIcon,
  StoreIcon,
  TrashIcon,
} from "./icons";
import { QueryBoundary } from "./QueryBoundary";
import {
  collapsiblePanel,
  dialogBackdrop,
  dialogContent,
  iconButton,
  popupContent,
  pressable,
  sidebarButton,
} from "./styles";
import { TitleTooltip } from "./TitleTooltip";
import { closeTab } from "./Workspace";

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
  const addProject = useCreateProject();
  const removeConversation = useRemoveConversation(closeTab);
  const shortcuts = useAppHotkeys();
  const formatForAria = createFormatForAria();

  const menu = createMenuController<Conversation>();
  const [renamingId, setRenamingId] = createSignal<string>();
  // Kept after the dialog closes, so its text stays put while it animates out.
  const [deleteTarget, setDeleteTarget] = createSignal<Conversation>();
  const [deleteOpen, setDeleteOpen] = createSignal(false);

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
              aria-keyshortcuts={formatForAria(shortcuts()["conversation.new"].hotkey)}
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
                    <ConversationItem
                      conversation={conversation}
                      menu={menu}
                      renaming={renamingId() === conversation.id}
                      onRenameEnd={() => setRenamingId(undefined)}
                    />
                  </li>
                )}
              </For>
            </ul>
          </QueryBoundary>
        </SidebarSection>

        <SidebarSection
          id="projects"
          title={m.projects()}
          action={
            <Button
              aria-label={m.add_project_folder()}
              class={iconButton}
              onClick={() => addProject()}
            >
              <PlusIcon class="size-4 shrink-0" />
            </Button>
          }
        >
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
                                <ConversationItem
                                  conversation={conversation}
                                  menu={menu}
                                  renaming={renamingId() === conversation.id}
                                  onRenameEnd={() => setRenamingId(undefined)}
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
          </QueryBoundary>
        </SidebarSection>
      </div>

      <Menu
        controller={menu}
        onAction={(action) => {
          const conversation = menu.getPayload();
          if (!conversation) return;
          if (action === "rename") {
            setRenamingId(conversation.id);
          } else {
            setDeleteTarget(conversation);
            setDeleteOpen(true);
          }
        }}
      >
        <MenuContent class={`${popupContent} min-w-36`}>
          <MenuItem value="rename" class="gap-2 py-1.5">
            <MenuItemIcon>
              <PencilIcon class="size-4" />
            </MenuItemIcon>
            {m.rename()}
          </MenuItem>
          <MenuItem value="delete" class="text-danger gap-2 py-1.5">
            <MenuItemIcon>
              <TrashIcon class="size-4" />
            </MenuItemIcon>
            {m.delete()}
          </MenuItem>
        </MenuContent>
      </Menu>

      <AlertDialog open={deleteOpen()} onOpenChange={setDeleteOpen}>
        <AlertDialogBackdrop class={dialogBackdrop} />
        <AlertDialogContent class={dialogContent}>
          <AlertDialogTitle class="text-base font-semibold wrap-break-word">
            {m.delete_conversation_title({
              title: deleteTarget()?.title ?? m.untitled_conversation(),
            })}
          </AlertDialogTitle>
          <AlertDialogDescription class="text-fg-muted">
            {m.delete_conversation_description()}
          </AlertDialogDescription>
          <div class="flex justify-end gap-2">
            <AlertDialogClose class={pressable}>{m.cancel()}</AlertDialogClose>
            <AlertDialogClose
              value="confirm"
              data-variant="destructive"
              class={pressable}
              action={() => removeConversation(deleteTarget()!.id)}
            >
              {m.delete()}
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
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

// Right-clicking a conversation or pressing its "more" button opens the one shared menu.
function ConversationItem(props: {
  conversation: Conversation;
  menu: MenuController<Conversation>;
  renaming: boolean;
  onRenameEnd: () => void;
}) {
  return (
    <Show
      when={props.renaming}
      fallback={
        <MenuContextTrigger
          controller={props.menu}
          payload={props.conversation}
          class="group/conversation relative"
        >
          <ConversationLink id={props.conversation.id} title={props.conversation.title} />
          <MenuTrigger
            controller={props.menu}
            payload={props.conversation}
            aria-label={m.conversation_actions()}
            class={`${iconButton} absolute inset-y-0.5 inset-e-0.5 opacity-0 group-hover/conversation:opacity-100 focus-visible:opacity-100 data-open:opacity-100`}
          >
            <EllipsisIcon class="size-4 shrink-0" />
          </MenuTrigger>
        </MenuContextTrigger>
      }
    >
      <RenameInput conversation={props.conversation} onDone={props.onRenameEnd} />
    </Show>
  );
}

// Enter or leaving the field saves; Escape keeps the old title.
function RenameInput(props: { conversation: Conversation; onDone: () => void }) {
  const updateConversation = useUpdateConversation();
  const [value, setValue] = createSignal(props.conversation.title ?? "");
  let input: HTMLInputElement | undefined;
  let done = false;

  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    const title = value().trim();
    if (save && title && title !== props.conversation.title) {
      void updateConversation
        .mutate({ id: props.conversation.id, title })
        .catch((error) => console.error("Couldn't rename conversation", error));
    }
    props.onDone();
  };

  // The menu that started the rename hands focus back to its trigger first; this takes it after.
  onSettled(() => {
    input!.focus();
    input!.select();
  });

  return (
    <Input
      ref={(element) => (input = element)}
      aria-label={m.rename_conversation()}
      placeholder={m.untitled_conversation()}
      maxlength={200}
      value={value()}
      onValueChange={setValue}
      onKeyDown={(event) => {
        if (event.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
      class="h-8 w-full px-2"
    />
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
      class="text-fg-muted hover:bg-muted hover:text-fg animate-in fade-in-0 data-[status=active]:bg-muted data-[status=active]:text-fg flex h-8 w-full min-w-0 items-center justify-start rounded-md border-0 bg-transparent px-2 pe-8 font-normal no-underline transition-colors duration-200 data-[status=active]:font-medium"
    />
  );
}
