import { extractMessageText } from "@aio-ai/backend/shared";
import type { Conversation } from "@aio-ai/backend/types";
import { useQueryClient } from "@tanstack/solid-query";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import { createEffect, createMemo, For, Match, onCleanup, Show, Switch } from "solid-js";

import { chatClient, useChatSnapshot } from "../lib/chat";
import { useMessages, useRPC } from "../lib/queries";
import { m } from "../paraglide/messages.js";
import { Composer } from "./Composer";
import { Markdown } from "./Markdown";
import { collapsiblePanel } from "./styles";

// How close to the bottom still counts as following the reply.
const pinThreshold = 48;

export function ChatView(props: { conversation: Conversation }) {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  const messages = useMessages(() => props.conversation.id);
  const client = createMemo(() =>
    chatClient(props.conversation.id, messages.data, { rpc: rpc(), queryClient }),
  );
  const snapshot = useChatSnapshot(client);

  let region: HTMLDivElement | undefined;
  let pinned = true;
  let scrollFrame: number | undefined;
  onCleanup(() => {
    if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame);
  });

  createEffect(
    () => [snapshot().messages, snapshot().error] as const,
    () => {
      if (!pinned || !region || scrollFrame !== undefined) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = undefined;
        if (pinned && region) region.scrollTop = region.scrollHeight;
      });
    },
  );

  return (
    <div class="flex h-full flex-col">
      <div
        ref={(element) => (region = element)}
        class="scroll-fade-y min-h-0 flex-1 scrollbar-gutter-both overflow-y-auto"
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          pinned = scrollHeight - scrollTop - clientHeight < pinThreshold;
        }}
      >
        <Show
          when={snapshot().messages.length > 0}
          fallback={
            <p class="text-fg-muted animate-in fade-in-0 grid h-full place-items-center px-6 text-center text-balance duration-300 ease-out">
              {m.no_messages()}
            </p>
          }
        >
          <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-6">
            <For each={snapshot().messages} keyed={false}>
              {(message, index) => (
                <Switch>
                  <Match when={message().role === "user"}>
                    {/* Markdown folds a single newline into a space; keep the lines as typed. */}
                    <Markdown
                      text={extractMessageText(message(), "")}
                      class="bg-muted max-w-[85%] min-w-0 self-end rounded-2xl px-4 py-2 [--markdown-code-bg:var(--color-surface)] [&_.code-block]:-mx-2 [&_.code-block]:rounded-lg [&_p]:whitespace-pre-wrap"
                    />
                  </Match>
                  <Match when={message().role === "assistant"}>
                    <div class="flex min-w-0 flex-col gap-3">
                      <For
                        each={message().parts.filter(
                          (part) =>
                            part.type === "text" ||
                            part.type === "thinking" ||
                            (part.type === "tool-call" &&
                              (part.name === "search" || part.name === "fetch")),
                        )}
                        keyed={false}
                      >
                        {(part) => {
                          const content = () => {
                            const value = part();
                            if (value.type === "text" || value.type === "thinking")
                              return value.content;
                            return "";
                          };
                          const webTool = () => {
                            const value = part();
                            if (value.type === "tool-call") return value;
                          };
                          const isLatestMessage = () => index === snapshot().messages.length - 1;
                          return (
                            <Switch>
                              <Match when={webTool()}>
                                {(call) => (
                                  <p class="text-fg-muted text-xs" role="status">
                                    {call().name === "search"
                                      ? m.web_tool_search()
                                      : m.web_tool_fetch()}
                                    {call().state === "error"
                                      ? ` · ${m.web_tool_failed()}`
                                      : call().state !== "complete" &&
                                          snapshot().isLoading &&
                                          isLatestMessage()
                                        ? ` · ${m.web_tool_running()}`
                                        : ""}
                                  </p>
                                )}
                              </Match>
                              <Match when={part().type === "text"}>
                                <Markdown text={content()} />
                              </Match>
                              <Match when={part().type === "thinking"}>
                                <Collapsible>
                                  <CollapsibleTrigger class="text-fg-muted hover:text-fg h-7 min-h-0 w-fit gap-1 rounded-md border-0 bg-transparent px-0 text-xs font-medium shadow-none transition-colors">
                                    {snapshot().isLoading &&
                                    isLatestMessage() &&
                                    message().parts.at(-1) === part()
                                      ? m.thinking()
                                      : m.thoughts()}
                                  </CollapsibleTrigger>
                                  <CollapsiblePanel class={collapsiblePanel}>
                                    <Markdown
                                      text={content()}
                                      class="text-fg-muted border-line border-s-2 ps-3 text-[0.8125rem]"
                                    />
                                  </CollapsiblePanel>
                                </Collapsible>
                              </Match>
                            </Switch>
                          );
                        }}
                      </For>
                    </div>
                  </Match>
                </Switch>
              )}
            </For>
            <Show when={snapshot().isLoading && snapshot().messages.at(-1)?.role === "user"}>
              <span aria-hidden="true" class="bg-fg-muted size-2 animate-pulse rounded-full" />
            </Show>
            <Show when={snapshot().error}>
              {(error) => (
                <p role="alert" class="text-danger wrap-break-word">
                  {m.reply_failed({ error: error().message })}
                </p>
              )}
            </Show>
          </div>
        </Show>
      </div>
      <div class="mx-auto w-full max-w-3xl px-6 pb-6">
        <Composer
          conversation={props.conversation}
          isLoading={snapshot().isLoading}
          onSend={(text) => {
            pinned = true;
            void client().sendMessage(text);
          }}
          onStop={() => client().stop()}
        />
      </div>
    </div>
  );
}
