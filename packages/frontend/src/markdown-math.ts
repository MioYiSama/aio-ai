import type { ComponentNode, MarkdownExtension } from "@tanstack/markdown";
import { renderToString } from "katex";

const displayOpening = /^ {0,3}(\$\$(?!\$)|\\\[)(.*)$/;
// A closing dollar before a digit is likely the start of another price.
const inlineMath = /(?<!\$)\$(?![\s$])((?:\\[^\n]|[^\\$`\n])+)(?<!\s)\$(?![\d$])/y;
const priceInProse = /^\d+(?:[.,]\d+)*[.,;:!?]?\s+\p{L}{2}/u;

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
      if (!rest.endsWith(closing)) return;
      const tex = rest.slice(0, -closing.length).trim();
      if (!tex) return;
      consume(1);
      return displayNode(tex);
    }

    for (let end = index + 1; end < lines.length; end++) {
      const line = lines[end]!.trim();
      if (line === closing) {
        const tex = lines
          .slice(index + 1, end)
          .join("\n")
          .trim();
        if (!tex) return;
        consume(end - index + 1);
        return displayNode(tex);
      }
      if (line === "$$" || line === "\\[") return;
    }
  },
  inlineParser: {
    markers: "$",
    parse({ source, index }) {
      inlineMath.lastIndex = index;
      const match = inlineMath.exec(source);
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
    return renderToString(node.attributes.tex!, {
      displayMode: node.type === "component",
      throwOnError: false,
      trust: false,
      maxSize: 20,
    });
  },
};
