import { Button } from "@ui-sdk/solid/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/solid/collapsible";
import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";

import {
  describeCodeLanguage,
  ensureCodeLanguageAssets,
  highlighter,
  resolveLanguageKey,
} from "#renderer/lib/markdown/languages.ts";
import { m } from "#renderer/paraglide/messages.js";

import { CheckIcon, ChevronDownIcon, CopyIcon } from "./icons";
import { collapsiblePanel, iconButton } from "./styles";

export function CodeBlock(props: { code: string; lang: string | undefined }) {
  createEffect(
    () => props.lang,
    (lang) => ensureCodeLanguageAssets(lang),
  );

  const language = createMemo(() => describeCodeLanguage(props.lang));
  const block = createMemo(() => {
    const hl = highlighter();
    const resolved = hl.normalizeLanguage(resolveLanguageKey(props.lang) || props.lang);
    return hl.renderCodeBlockData({ code: props.code, lang: resolved, lineNumbers: true });
  });

  const [copied, setCopied] = createSignal(false);
  let resetCopied: number | undefined;
  let disposed = false;
  onCleanup(() => {
    disposed = true;
    window.clearTimeout(resetCopied);
  });

  async function copy() {
    await navigator.clipboard.writeText(block().copyText);
    if (disposed) return;
    setCopied(true);
    window.clearTimeout(resetCopied);
    resetCopied = window.setTimeout(() => {
      if (!disposed) setCopied(false);
    }, 1500);
  }

  return (
    <Collapsible
      defaultOpen
      class="code-block group/code border-line bg-surface text-fg overflow-hidden rounded-xl border"
    >
      <div class="border-line flex h-10 items-center gap-2 border-b ps-3.5 pe-1.5 transition-[border-color] group-data-closed/code:border-transparent">
        <img src={language().icon} alt="" class="size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate text-[0.8125rem]">
          {language().label ?? m.plain_text()}
        </span>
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
