import { describe, expect, it } from "vite-plus/test";

import { splitMarkdownSegments } from "./blocks";

describe("splitMarkdownSegments", () => {
  it("splits top-level blocks while preserving fences and display math", () => {
    const md = [
      "First paragraph.",
      "",
      "```ts",
      "const a = 1;",
      "",
      "const b = 2;",
      "```",
      "",
      "$$",
      "x = 1",
      "",
      "y = 2",
      "$$",
      "",
      "Tail paragraph.",
    ].join("\n");

    const segments = splitMarkdownSegments(md);
    expect(segments).toEqual([
      "First paragraph.",
      "```ts\nconst a = 1;\n\nconst b = 2;\n```",
      "$$\nx = 1\n\ny = 2\n$$",
      "Tail paragraph.",
    ]);
  });

  it("keeps documents with reference link definitions as a single segment", () => {
    const md = "See [docs][ref].\n\n[ref]: https://example.com";
    expect(splitMarkdownSegments(md)).toEqual([md]);
  });
});
