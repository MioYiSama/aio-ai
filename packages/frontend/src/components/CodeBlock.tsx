import { Dynamic } from "@solidjs/web";
import { createHighlighter } from "@tanstack/highlight/core";
import * as languages from "@tanstack/highlight/languages";
import { Button } from "@ui-sdk/solid/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import { createMemo, createSignal, onCleanup, Show } from "solid-js";

import { m } from "../paraglide/messages.js";
import {
  CheckIcon,
  ChevronDownIcon,
  CodeIcon,
  CopyIcon,
  FileTextIcon,
  TerminalIcon,
} from "./icons";
import { collapsiblePanel, iconButton } from "./styles";

// Models answer in any language, so every grammar is registered. An unknown fence language
// highlights as plain text.
const highlighter = createHighlighter({ languages: Object.values(languages) });

// Names as written by their communities, keyed by fence language or registered name.
const languageNames: Record<string, string> = {
  bash: "Bash",
  batch: "Batch",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  css: "CSS",
  dart: "Dart",
  diff: "Diff",
  dockerfile: "Dockerfile",
  elixir: "Elixir",
  fsharp: "F#",
  go: "Go",
  graphql: "GraphQL",
  haskell: "Haskell",
  html: "HTML",
  java: "Java",
  js: "JavaScript",
  json: "JSON",
  jsx: "JSX",
  kotlin: "Kotlin",
  latex: "LaTeX",
  less: "Less",
  lua: "Lua",
  makefile: "Makefile",
  markdown: "Markdown",
  objectivec: "Objective-C",
  php: "PHP",
  powershell: "PowerShell",
  python: "Python",
  ruby: "Ruby",
  rust: "Rust",
  scala: "Scala",
  scss: "SCSS",
  shell: "Shell",
  sql: "SQL",
  svelte: "Svelte",
  swift: "Swift",
  toml: "TOML",
  ts: "TypeScript",
  tsx: "TSX",
  vue: "Vue",
  xml: "XML",
  yaml: "YAML",
  zsh: "Zsh",
};

const shells: Record<string, true> = { batch: true, powershell: true, shell: true };

export function CodeBlock(props: { code: string; lang: string | undefined }) {
  const lang = () => highlighter.normalizeLanguage(props.lang);
  const block = createMemo(() =>
    highlighter.renderCodeBlockData({ code: props.code, lang: lang(), lineNumbers: true }),
  );
  const name = () => {
    const written = props.lang?.toLowerCase();
    if (!written) return m.plain_text();
    return languageNames[written] ?? languageNames[lang()] ?? props.lang;
  };
  const icon = () =>
    shells[lang()] ? TerminalIcon : lang() === "plaintext" ? FileTextIcon : CodeIcon;

  const [copied, setCopied] = createSignal(false);
  let resetCopied: number | undefined;
  onCleanup(() => window.clearTimeout(resetCopied));

  async function copy() {
    await navigator.clipboard.writeText(block().copyText);
    setCopied(true);
    window.clearTimeout(resetCopied);
    resetCopied = window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Collapsible
      defaultOpen
      class="code-block group/code border-line bg-surface text-fg overflow-hidden rounded-xl border"
    >
      <div class="border-line flex h-10 items-center gap-2 border-b ps-3.5 pe-1.5 transition-[border-color] group-data-closed/code:border-transparent">
        <Dynamic component={icon()} class="text-fg-muted size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate text-[0.8125rem]">{name()}</span>
        <Button
          aria-label={copied() ? m.copied() : m.copy_code()}
          class={iconButton}
          onClick={() => void copy().catch(console.error)}
        >
          <Show when={copied()} fallback={<CopyIcon class="size-4 shrink-0" />}>
            <CheckIcon class="size-4 shrink-0" />
          </Show>
        </Button>
        <CollapsibleTrigger aria-label={m.toggle_code()} class={iconButton}>
          <ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-closed/code:-rotate-90" />
        </CollapsibleTrigger>
      </div>
      <CollapsiblePanel class={collapsiblePanel}>
        {/* The highlighter escapes the code; its markup is a <pre> with one span per line. */}
        <div
          style={{ "--line-digits": String(block().copyText.split("\n").length).length }}
          innerHTML={block().htmlMarkup}
        />
      </CollapsiblePanel>
    </Collapsible>
  );
}
