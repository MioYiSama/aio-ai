import { parseMarkdown } from "@tanstack/markdown/parser";
import { describe, expect, it } from "vite-plus/test";

import { hasMathSyntax, mathExtension, preprocessMath } from "./math";

const options = {
  extensions: [mathExtension],
  frontmatter: false,
  headingIds: false,
};

describe("mathExtension", () => {
  it("parses single-line and multi-line display math blocks", () => {
    const single = parseMarkdown("$$E = mc^2$$", options);
    expect(single.children).toMatchObject([
      { type: "component", name: "math", attributes: { tex: "E = mc^2" } },
    ]);

    const multiSameStart = parseMarkdown("$$x^2 +\ny^2$$", options);
    expect(multiSameStart.children).toMatchObject([
      { type: "component", name: "math", attributes: { tex: "x^2 +\ny^2" } },
    ]);

    const bracketMulti = parseMarkdown("\\[\na + b\n\\]", options);
    expect(bracketMulti.children).toMatchObject([
      { type: "component", name: "math", attributes: { tex: "a + b" } },
    ]);
  });

  it("handles multiple $$...$$ on one line without corrupting into one block", () => {
    const doc = parseMarkdown("$$a$$ + $$b$$", options);
    expect(doc.children).toHaveLength(1);
    const para = doc.children[0]!;
    expect(para.type).toBe("paragraph");
    if (para.type === "paragraph") {
      const mathNodes = para.children.filter(
        (node) => node.type === "inlineComponent" && node.name === "math",
      );
      expect(mathNodes).toHaveLength(2);
    }
  });

  it("parses $...$ and \\(...\\) inline math while ignoring prices and inline code", () => {
    const paren = parseMarkdown(
      preprocessMath("Value is \\(x^2 + 1\\) and `\\(code\\)` here."),
      options,
    );
    expect(paren.children[0]?.type).toBe("paragraph");
    if (paren.children[0]?.type === "paragraph") {
      expect(
        paren.children[0].children.some(
          (node) =>
            node.type === "inlineComponent" &&
            node.name === "math" &&
            node.attributes.tex === "x^2 + 1",
        ),
      ).toBe(true);
      expect(
        paren.children[0].children.some(
          (node) => node.type === "inlineCode" && node.value === "\\(code\\)",
        ),
      ).toBe(true);
    }

    const price = parseMarkdown("It costs $5 and $10 total.", options);
    if (price.children[0]?.type === "paragraph") {
      expect(price.children[0].children.some((node) => node.type === "inlineComponent")).toBe(
        false,
      );
    }
  });

  it("detects math syntax hints accurately", () => {
    expect(hasMathSyntax("Plain text with no math")).toBe(false);
    expect(hasMathSyntax("Inline $x$")).toBe(true);
    expect(hasMathSyntax("Paren \\(x\\)")).toBe(true);
    expect(hasMathSyntax("Block $$\nx\n$$")).toBe(true);
  });
});
