import type { ComponentNode, MarkdownExtension } from "@tanstack/markdown";
import type katexType from "katex";
import { createSignal } from "solid-js";

const displayOpening = /^ {0,3}(\$\$(?!\$)|\\\[)(.*)$/;
// A closing dollar before a digit is likely the start of another price.
const inlineDollarMath = /(?<!\$)\$(?![\s$])((?:\\[^\n]|[^\\$`\n])+)(?<!\s)\$(?![\d$])/y;
// Inline double-dollar math (e.g. `$$a$$ + $$b$$` on a single line).
const inlineDoubleDollarMath = /\$\$(?!\$)([^\n]+?)\$\$(?!\$)/y;
// Internal sentinel emitted by `preprocessMath` for `\(...\)`, because @tanstack/markdown
// consumes backslash-escaped punctuation before custom inline parsers run.
const PAREN_OPEN = "\uE000";
const PAREN_CLOSE = "\uE001";
const inlineParenSentinel = new RegExp(`${PAREN_OPEN}([^\\n${PAREN_CLOSE}]+)${PAREN_CLOSE}`, "y");
const priceInProse = /^\d+(?:[.,]\d+)*[.,;:!?]?\s+\p{L}{2}/u;
const mathSyntaxHint = /\$\$|\$(?![\s$])|\\[([]/;
const fencePattern = /^ {0,3}(`{3,}|~{3,})/;

type RenderToString = typeof katexType.renderToString;

let katexRender: RenderToString | null = null;
let katexPromise: Promise<RenderToString> | null = null;
const [katexLoaded, setKatexLoaded] = createSignal(false);

export { katexLoaded };

export function hasMathSyntax(text: string): boolean {
  return mathSyntaxHint.test(text);
}

/**
 * Rewrites inline `\(...\)` math outside fenced code blocks and inline code spans into
 * internal sentinel delimiters so `@tanstack/markdown`'s backslash escape rule does not eat `\(`.
 */
export function preprocessMath(source: string): string {
  if (!source.includes("\\(")) return source;
  const lines = source.split("\n");
  let fenceChar: "`" | "~" | null = null;
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (fenceChar) {
      const closeMatch = fencePattern.exec(line);
      if (
        closeMatch &&
        closeMatch[1]![0] === fenceChar &&
        closeMatch[1]!.length >= fenceLen &&
        line.slice(closeMatch[0].length).trim() === ""
      ) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = fencePattern.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      const rest = line.slice(fenceMatch[0].length);
      if (marker[0] !== "`" || !rest.includes("`")) {
        fenceChar = marker[0] as "`" | "~";
        fenceLen = marker.length;
        continue;
      }
    }

    if (!line.includes("\\(")) continue;
    lines[i] = rewriteLineParenMath(line);
  }

  return lines.join("\n");
}

function rewriteLineParenMath(line: string): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    // Preserve inline code spans verbatim.
    if (line[i] === "`") {
      let ticks = 1;
      while (line[i + ticks] === "`") ticks++;
      const delimiter = "`".repeat(ticks);
      const close = line.indexOf(delimiter, i + ticks);
      if (close !== -1) {
        out += line.slice(i, close + ticks);
        i = close + ticks;
        continue;
      }
      out += delimiter;
      i += ticks;
      continue;
    }

    if (line[i] === "\\" && line[i + 1] === "(" && line[i - 1] !== "\\") {
      const close = line.indexOf("\\)", i + 2);
      if (close !== -1) {
        const tex = line.slice(i + 2, close).trim();
        if (tex) {
          out += `${PAREN_OPEN}${tex}${PAREN_CLOSE}`;
          i = close + 2;
          continue;
        }
      }
    }

    out += line[i]!;
    i++;
  }
  return out;
}

export function loadKatex(): Promise<RenderToString> {
  if (katexRender) return Promise.resolve(katexRender);
  if (!katexPromise) {
    katexPromise = Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(
      ([mod]) => {
        katexRender = mod.renderToString;
        setKatexLoaded(true);
        return katexRender;
      },
    );
  }
  return katexPromise;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function displayNode(tex: string): ComponentNode {
  return { type: "component", name: "math", attributes: { tex }, children: [] };
}

export const mathExtension: MarkdownExtension = {
  name: "math",
  parseBlock({ lines, index, consume }) {
    const opening = displayOpening.exec(lines[index]!);
    if (!opening) return;

    const closing = opening[1] === "$$" ? "$$" : "\\]";
    const rest = opening[2]!.trim();

    if (rest) {
      const closeIndex = rest.indexOf(closing);
      if (closeIndex !== -1) {
        // Only treat as a single display block if the closing delimiter is at the very end
        // and there isn't another expression on the same line (like `$$a$$ + $$b$$`).
        if (closeIndex !== rest.length - closing.length) return;
        const tex = rest.slice(0, closeIndex).trim();
        if (!tex) return;
        consume(1);
        return displayNode(tex);
      }

      // Multi-line display block starting with content on the opening line, e.g. `$$x^2 +\ny^2$$`.
      for (let end = index + 1; end < lines.length; end++) {
        const line = lines[end]!;
        const trimmed = line.trim();
        if (trimmed === closing) {
          const tex = [rest, ...lines.slice(index + 1, end)].join("\n").trim();
          if (!tex) return;
          consume(end - index + 1);
          return displayNode(tex);
        }
        if (trimmed.endsWith(closing)) {
          const tail = trimmed.slice(0, -closing.length);
          if (tail.includes(closing)) return;
          const tex = [rest, ...lines.slice(index + 1, end), tail].join("\n").trim();
          if (!tex) return;
          consume(end - index + 1);
          return displayNode(tex);
        }
        if (trimmed === "$$" || trimmed === "\\[") return;
      }
      return;
    }

    for (let end = index + 1; end < lines.length; end++) {
      const trimmed = lines[end]!.trim();
      if (trimmed === closing) {
        const tex = lines
          .slice(index + 1, end)
          .join("\n")
          .trim();
        if (!tex) return;
        consume(end - index + 1);
        return displayNode(tex);
      }
      if (trimmed.endsWith(closing)) {
        const tail = trimmed.slice(0, -closing.length);
        if (tail.includes(closing)) return;
        const tex = [...lines.slice(index + 1, end), tail].join("\n").trim();
        if (!tex) return;
        consume(end - index + 1);
        return displayNode(tex);
      }
      if (trimmed === "$$" || trimmed === "\\[") return;
    }
  },
  inlineParser: {
    markers: `$${PAREN_OPEN}`,
    parse({ source, index }) {
      if (source[index] === PAREN_OPEN) {
        inlineParenSentinel.lastIndex = index;
        const match = inlineParenSentinel.exec(source);
        if (!match) return;
        return {
          node: {
            type: "inlineComponent",
            name: "math",
            attributes: { tex: match[1]! },
            children: [],
          },
          length: match[0].length,
        };
      }

      if (source[index + 1] === "$") {
        inlineDoubleDollarMath.lastIndex = index;
        const match = inlineDoubleDollarMath.exec(source);
        if (!match) return;
        const tex = match[1]!.trim();
        if (!tex) return;
        return {
          node: {
            type: "inlineComponent",
            name: "math",
            attributes: { tex },
            children: [],
          },
          length: match[0].length,
        };
      }

      inlineDollarMath.lastIndex = index;
      const match = inlineDollarMath.exec(source);
      if (!match) return;
      const tex = match[1]!;
      if (priceInProse.test(tex)) return;
      return {
        node: {
          type: "inlineComponent",
          name: "math",
          attributes: { tex },
          children: [],
        },
        length: match[0].length,
      };
    },
  },
  renderHtml(node) {
    if ((node.type !== "component" && node.type !== "inlineComponent") || node.name !== "math")
      return;
    const tex = node.attributes.tex ?? "";
    if (!katexRender) {
      void loadKatex().catch(console.error);
      const escaped = escapeHtml(tex);
      return node.type === "component"
        ? `<div class="katex-display font-mono text-sm">${escaped}</div>`
        : `<span class="font-mono text-[0.9em]">${escaped}</span>`;
    }
    return katexRender(tex, {
      displayMode: node.type === "component",
      throwOnError: false,
      trust: false,
      maxSize: 20,
    });
  },
};
