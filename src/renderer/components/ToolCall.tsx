import type { ToolCallPart, UIMessage } from "@tanstack/ai-client";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import { createEffect, createMemo, For, Match, Show, Switch } from "solid-js";

import {
  countLines,
  fileLanguage,
  isRecord,
  parseReadOutput,
  toolInput,
  toolResult,
} from "#renderer/lib/chat/tool-calls.ts";
import {
  describeCodeLanguage,
  ensureCodeLanguageAssets,
  highlighter,
  resolveLanguageKey,
} from "#renderer/lib/markdown/languages.ts";
import { m } from "#renderer/paraglide/messages.js";

import {
  ChevronDownIcon,
  GlobeIcon,
  LoaderCircleIcon,
  SearchIcon,
  SquareTerminalIcon,
} from "./icons";
import { Markdown } from "./Markdown";
import { collapsiblePanel } from "./styles";

const headerClass = "flex h-9 w-full min-w-0 items-center gap-2 px-3";

const verbs: Record<string, () => string> = {
  read: m.tool_read,
  write: m.tool_write,
  edit: m.tool_edit,
  bash: m.tool_bash,
  search: m.tool_search,
  fetch: m.tool_fetch,
};

interface SearchResult {
  title: string;
  url: string;
  summary: string;
  date: string | null;
}

function textLines(text: string): string[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

export function ToolCall(props: { part: ToolCallPart; message: UIMessage; running: boolean }) {
  const input = createMemo(() => toolInput(props.part));
  const result = createMemo(() => toolResult(props.message, props.part));
  const text = (key: string) => {
    const value = input()?.[key];
    return typeof value === "string" ? value : undefined;
  };
  const outputField = (key: string) => {
    const output = result().output;
    return isRecord(output) ? output[key] : undefined;
  };

  const isFileTool = () =>
    props.part.name === "read" || props.part.name === "write" || props.part.name === "edit";
  const language = createMemo(() => (isFileTool() ? fileLanguage(text("path") ?? "") : undefined));
  createEffect(language, (lang) => ensureCodeLanguageAssets(lang));

  const fullTarget = () => {
    switch (props.part.name) {
      case "bash":
        return text("command") ?? "";
      case "search":
        return text("query") ?? "";
      case "fetch":
        return text("url") ?? "";
      default:
        return text("path") ?? "";
    }
  };
  const shownTarget = () => {
    if (props.part.name === "bash") return fullTarget().split("\n", 1)[0];
    if (props.part.name === "fetch") return fullTarget().replace(/^https?:\/\//, "");
    return fullTarget();
  };

  const readOutput = () => {
    const output = result().output;
    return props.part.name === "read" && typeof output === "string" ? output : undefined;
  };
  const readParsed = createMemo(() => {
    const output = readOutput();
    return output === undefined ? null : parseReadOutput(output);
  });
  const writeContent = () => (props.part.name === "write" ? text("content") : undefined);
  const editStrings = () => {
    const oldString = text("oldString");
    const newString = text("newString");
    return props.part.name === "edit" && oldString !== undefined && newString !== undefined
      ? { oldString, newString }
      : undefined;
  };
  const command = () => (props.part.name === "bash" ? text("command") : undefined);
  const bashOutcome = () => {
    if (props.part.name !== "bash" || !isRecord(result().output)) return undefined;
    const exitCode = outputField("exitCode");
    const output = outputField("output");
    return {
      exitCode: typeof exitCode === "number" ? exitCode : null,
      timedOut: outputField("timedOut") === true,
      output: typeof output === "string" ? output : "",
    };
  };
  const searchResults = createMemo(() => {
    const results = props.part.name === "search" ? outputField("results") : undefined;
    if (!Array.isArray(results)) return undefined;
    return results.filter(
      (item): item is SearchResult =>
        isRecord(item) && typeof item.title === "string" && typeof item.url === "string",
    );
  });
  const fetchContent = () => {
    const content = props.part.name === "fetch" ? outputField("content") : undefined;
    return typeof content === "string" ? content : undefined;
  };
  const failed = () => !props.running && result().error !== undefined;

  const hasBody = () => {
    if (failed()) return result().error !== "";
    switch (props.part.name) {
      case "read":
        return readOutput() !== undefined;
      case "write":
        return writeContent() !== undefined;
      case "edit":
        return editStrings() !== undefined;
      case "bash":
        return command() !== undefined;
      case "search":
        return (searchResults()?.length ?? 0) > 0;
      case "fetch":
        return fetchContent() !== undefined;
      default:
        return false;
    }
  };

  const headerContent = () => (
    <>
      <Switch>
        <Match when={isFileTool()}>
          <img src={describeCodeLanguage(language()).icon} alt="" class="size-4 shrink-0" />
        </Match>
        <Match when={props.part.name === "bash"}>
          <SquareTerminalIcon class="text-fg-muted size-4 shrink-0" />
        </Match>
        <Match when={props.part.name === "search"}>
          <SearchIcon class="text-fg-muted size-4 shrink-0" />
        </Match>
        <Match when={props.part.name === "fetch"}>
          <GlobeIcon class="text-fg-muted size-4 shrink-0" />
        </Match>
      </Switch>
      <span class="text-fg-muted shrink-0">{verbs[props.part.name]?.() ?? props.part.name}</span>
      <span
        class="text-fg min-w-0 flex-1 truncate text-start font-mono text-xs"
        title={fullTarget()}
      >
        {shownTarget()}
      </span>
      <span class="flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
        <Switch>
          <Match when={props.running}>
            <LoaderCircleIcon class="text-fg-muted size-3.5 animate-spin" />
            <span class="sr-only">{m.tool_running()}</span>
          </Match>
          <Match when={failed()}>
            <span class="text-danger">{m.tool_failed()}</span>
          </Match>
          <Match when={readParsed()}>
            {(parsed) => (
              <span class="text-fg-muted">
                {m.tool_lines({ start: parsed().startLine, end: parsed().endLine })}
              </span>
            )}
          </Match>
          <Match when={writeContent() !== undefined}>
            <span class="text-success">+{countLines(writeContent() ?? "")}</span>
          </Match>
          <Match when={editStrings()}>
            {(strings) => (
              <>
                <span class="text-success">+{countLines(strings().newString)}</span>
                <span class="text-danger">−{countLines(strings().oldString)}</span>
              </>
            )}
          </Match>
          <Match when={bashOutcome()}>
            {(bash) => (
              <Switch>
                <Match when={bash().timedOut}>
                  <span class="text-warning">{m.tool_timed_out()}</span>
                </Match>
                <Match when={bash().exitCode !== 0}>
                  <span class="text-danger">
                    {m.tool_exit_code({ code: String(bash().exitCode ?? "?") })}
                  </span>
                </Match>
              </Switch>
            )}
          </Match>
          <Match when={searchResults()}>
            {(results) => (
              <span class="text-fg-muted">{m.tool_results({ count: results().length })}</span>
            )}
          </Match>
        </Switch>
      </span>
    </>
  );

  return (
    <Collapsible class="group/tool border-line bg-surface overflow-hidden rounded-xl border text-[0.8125rem]">
      <Show when={hasBody()} fallback={<div class={headerClass}>{headerContent()}</div>}>
        <CollapsibleTrigger
          class={`${headerClass} hover:bg-muted min-h-0 justify-start rounded-none border-0 bg-transparent font-normal shadow-none transition-colors`}
        >
          {headerContent()}
          <ChevronDownIcon class="text-fg-muted size-3.5 shrink-0 transition-transform group-data-closed/tool:-rotate-90" />
        </CollapsibleTrigger>
        <CollapsiblePanel class={collapsiblePanel}>
          <div class="border-line max-h-80 overflow-auto border-t">
            <Switch>
              <Match when={failed()}>
                <p class="text-danger px-3 py-2 text-xs wrap-break-word whitespace-pre-wrap">
                  {result().error}
                </p>
              </Match>
              <Match when={readParsed()}>
                {(parsed) => (
                  <CodeLines
                    code={parsed().code}
                    lang={language() ?? ""}
                    startLine={parsed().startLine}
                  />
                )}
              </Match>
              <Match when={readOutput()}>
                {(output) => (
                  <pre class="text-fg-muted px-3 py-2 font-mono text-xs whitespace-pre">
                    {output()}
                  </pre>
                )}
              </Match>
              <Match when={writeContent() !== undefined}>
                <CodeLines
                  code={(writeContent() ?? "").replace(/\n$/, "")}
                  lang={language() ?? ""}
                  startLine={1}
                />
              </Match>
              <Match when={editStrings()}>
                {(strings) => (
                  <div class="min-w-fit py-2 font-mono text-xs leading-relaxed">
                    <For each={textLines(strings().oldString)}>
                      {(line) => (
                        <div class="bg-danger-soft px-3 whitespace-pre">
                          <span class="text-danger select-none">− </span>
                          {line}
                        </div>
                      )}
                    </For>
                    <For each={textLines(strings().newString)}>
                      {(line) => (
                        <div class="bg-success-soft px-3 whitespace-pre">
                          <span class="text-success select-none">+ </span>
                          {line}
                        </div>
                      )}
                    </For>
                  </div>
                )}
              </Match>
              <Match when={command() !== undefined}>
                <pre class="px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre">
                  <span class="text-fg">$ {command()}</span>
                  <Show when={bashOutcome()?.output}>
                    {(output) => (
                      <>
                        {"\n"}
                        <span class="text-fg-muted">{output()}</span>
                      </>
                    )}
                  </Show>
                </pre>
              </Match>
              <Match when={searchResults()}>
                {(results) => (
                  <ul class="divide-line divide-y">
                    <For each={results()}>
                      {(item) => (
                        <li class="min-w-0 px-3 py-2">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            class="text-fg block truncate font-medium hover:underline"
                          >
                            {item.title}
                          </a>
                          <p class="text-fg-muted truncate text-xs">
                            {URL.parse(item.url)?.hostname ?? item.url}
                            {item.date ? ` · ${item.date}` : ""}
                          </p>
                          <p class="text-fg-muted line-clamp-2 text-xs wrap-break-word">
                            {item.summary}
                          </p>
                        </li>
                      )}
                    </For>
                  </ul>
                )}
              </Match>
              <Match when={fetchContent() !== undefined}>
                <div class="px-3 py-2">
                  <Markdown text={fetchContent() ?? ""} class="text-[0.8125rem]" />
                </div>
              </Match>
            </Switch>
          </div>
        </CollapsiblePanel>
      </Show>
    </Collapsible>
  );
}

function CodeLines(props: { code: string; lang: string; startLine: number }) {
  createEffect(
    () => props.lang,
    (lang) => ensureCodeLanguageAssets(lang),
  );
  const html = createMemo(() => {
    const hl = highlighter();
    const resolved = hl.normalizeLanguage(resolveLanguageKey(props.lang) || props.lang);
    return hl.renderCodeBlockData({ code: props.code, lang: resolved, lineNumbers: true })
      .htmlMarkup;
  });
  const lastLine = () => props.startLine + Math.max(countLines(props.code), 1) - 1;

  // The `markdown` class scopes the highlight colours and code-block rules in index.css.
  return (
    <div class="markdown">
      {/* The highlighter escapes the code; its markup is a <pre> with one span per line. */}
      <div
        class="code-block tool-code"
        style={{
          "--line-digits": String(lastLine()).length,
          "counter-reset": `tool-line ${props.startLine - 1}`,
        }}
        innerHTML={html()}
      />
    </div>
  );
}
