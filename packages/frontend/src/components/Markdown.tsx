import { dynamic } from "@solidjs/web";
import type { BlockNode, ListNode } from "@tanstack/markdown";
import { streamingMarkdownExtension } from "@tanstack/markdown/extensions/streaming";
import { renderBlock, renderInline } from "@tanstack/markdown/html";
import { parseMarkdown } from "@tanstack/markdown/parser";
import { createMemo, For, Match, Show, Switch } from "solid-js";

import { mathExtension } from "../markdown-math";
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

// Code fences render as components, wherever lists and quotes nest them; every other block is
// TanStack Markdown's HTML. Blocks are matched by position, so while a reply streams only the
// blocks that changed re-render, and an open code block keeps its state.
export function Markdown(props: { text: string; class?: string }) {
  const blocks = createMemo(() => parseMarkdown(props.text, options).children);
  return (
    <div class={["markdown", props.class]}>
      <Blocks nodes={blocks()} />
    </div>
  );
}

function Blocks(props: { nodes: BlockNode[] }) {
  return (
    <For each={props.nodes} keyed={false}>
      {(node) => <Block node={node()} />}
    </For>
  );
}

function Block(props: { node: BlockNode }) {
  return (
    <Switch fallback={<div class="contents" innerHTML={renderBlock(props.node, options)} />}>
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
              {(child, index) => (
                <Show
                  when={!props.node.loose || index === 0 ? paragraphHtml(child()) : undefined}
                  fallback={<Block node={child()} />}
                >
                  {(html) => <ParagraphElement innerHTML={html()} />}
                </Show>
              )}
            </For>
          </li>
        )}
      </For>
    </ListElement>
  );
}
