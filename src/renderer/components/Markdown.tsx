import { dynamic } from "@solidjs/web";
import type { BlockNode, ListNode } from "@tanstack/markdown";
import { streamingMarkdownExtension } from "@tanstack/markdown/extensions/streaming";
import { renderBlock, renderInline } from "@tanstack/markdown/html";
import { parseMarkdown } from "@tanstack/markdown/parser";
import { createEffect, createMemo, For, Match, Show, Switch } from "solid-js";

import { splitMarkdownSegments } from "#renderer/lib/markdown/blocks.ts";
import {
  hasMathSyntax,
  katexLoaded,
  loadKatex,
  mathExtension,
  preprocessMath,
} from "#renderer/lib/markdown/math.ts";

import { CodeBlock } from "./CodeBlock";

// Raw HTML in replies stays escaped: never set `allowHtml`.
const options = {
  extensions: [mathExtension, streamingMarkdownExtension()],
  frontmatter: false,
  headingIds: false,
};

const paragraphHtml = (node: BlockNode) =>
  node.type === "paragraph"
    ? node.children.map((inline) => renderInline(inline, options)).join("")
    : undefined;

function handleMarkdownClick(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return;
  const rawHref = anchor.getAttribute("href");
  if (!rawHref) return;
  event.preventDefault();
  const parsed = URL.parse(rawHref, window.location.href);
  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) return;
  // The main process denies the new window and opens the URL in the OS browser.
  window.open(parsed.href, "_blank", "noopener,noreferrer");
}

// Code fences render as components, wherever lists and quotes nest them; every other block is
// TanStack Markdown's HTML. Top-level segments are split on safe block boundaries so while a reply
// streams, settled paragraphs, code blocks, and math formulas are never re-parsed or rewritten.
export function Markdown(props: { text: string; class?: string }) {
  const segments = createMemo(() => splitMarkdownSegments(props.text));
  const needsMath = createMemo(() => hasMathSyntax(props.text));
  createEffect(needsMath, (needed) => {
    if (needed) void loadKatex().catch(console.error);
  });

  return (
    <div class={["markdown", props.class]} onClick={handleMarkdownClick}>
      <For each={segments()} keyed={false}>
        {(segment) => <MarkdownSegment source={segment()} />}
      </For>
    </div>
  );
}

function MarkdownSegment(props: { source: string }) {
  const blocks = createMemo(() => parseMarkdown(preprocessMath(props.source), options).children);
  return <Blocks nodes={blocks()} />;
}

function Blocks(props: { nodes: BlockNode[] }) {
  return (
    <For each={props.nodes} keyed={false}>
      {(node) => <Block node={node()} />}
    </For>
  );
}

function Block(props: { node: BlockNode }) {
  const html = createMemo(() => {
    // Re-render math HTML once KaTeX finishes lazy-loading.
    katexLoaded();
    return renderBlock(props.node, options);
  });

  return (
    <Switch fallback={<div class="contents" innerHTML={html()} />}>
      <Match when={props.node.type === "code" ? props.node : undefined}>
        {(node) => <CodeBlock code={node().value} lang={node().lang} />}
      </Match>
      <Match when={props.node.type === "list" ? props.node : undefined}>
        {(node) => <List node={node()} />}
      </Match>
      <Match when={props.node.type === "blockquote" ? props.node : undefined}>
        {(node) => (
          <blockquote>
            <Blocks nodes={node().children} />
          </blockquote>
        )}
      </Match>
    </Switch>
  );
}

// Mirrors TanStack Markdown's list HTML: a tight list puts its paragraphs inline.
function List(props: { node: ListNode }) {
  const ListElement = dynamic(() => (props.node.ordered ? "ol" : "ul"));
  const ParagraphElement = dynamic(() => (props.node.loose ? "p" : "span"));

  return (
    <ListElement
      start={props.node.ordered && props.node.start !== 1 ? props.node.start : undefined}
    >
      <For each={props.node.items} keyed={false}>
        {(item) => (
          <li>
            {item().checked !== undefined && (
              <input type="checkbox" disabled checked={item().checked} class="me-1.5" />
            )}
            <For each={item().children} keyed={false}>
              {(child, index) => {
                const inlineHtml = createMemo(() => {
                  katexLoaded();
                  return !props.node.loose || index === 0 ? paragraphHtml(child()) : undefined;
                });
                return (
                  <Show when={inlineHtml()} fallback={<Block node={child()} />}>
                    {(html) => <ParagraphElement innerHTML={html()} />}
                  </Show>
                );
              }}
            </For>
          </li>
        )}
      </For>
    </ListElement>
  );
}
