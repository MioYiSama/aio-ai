import { describe, expect, it } from "vite-plus/test";

import { LspFrameParser, toProblems } from "./protocol.ts";

function frame(payload: unknown): Buffer {
  const body = JSON.stringify(payload);
  return Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`, "utf8");
}

describe("LspFrameParser", () => {
  it("parses chunked frames, multi-message buffers, and UTF-8 byte lengths", () => {
    const parser = new LspFrameParser();
    const combined = Buffer.concat([
      frame({ id: 1, result: "你好世界" }),
      frame({ method: "notify", params: { ok: true } }),
    ]);

    const part1 = parser.push(combined.subarray(0, 12));
    expect(part1).toEqual([]);
    const part2 = parser.push(combined.subarray(12));
    expect(part2).toEqual([
      { id: 1, result: "你好世界" },
      { method: "notify", params: { ok: true } },
    ]);
  });

  it("throws on malformed headers missing Content-Length", () => {
    const parser = new LspFrameParser();
    expect(() => parser.push(Buffer.from("Bad-Header: 123\r\n\r\n{}"))).toThrow(/Content-Length/);
  });
});

describe("toProblems", () => {
  it("handles null code actions and missing edit changes without throwing", () => {
    const uri = "file:///test.tsx";
    const text = 'const a = "p-2";\nconst b = "px-2 py-2";';
    const problems = toProblems(
      uri,
      text,
      [
        {
          code: "suggestCanonicalClasses",
          message: "Use p-2",
          range: { start: { line: 1, character: 11 }, end: { line: 1, character: 20 } },
        },
        {
          code: "cssConflict",
          message: "Conflict",
          range: { start: { line: 0, character: 11 }, end: { line: 0, character: 14 } },
        },
      ],
      [
        [
          {
            title: "Replace with p-2",
            edit: {
              changes: {
                [uri]: [
                  {
                    range: { start: { line: 1, character: 11 }, end: { line: 1, character: 20 } },
                    newText: "p-2",
                  },
                ],
              },
            },
          },
          { title: "No-op action" },
        ],
        null,
      ],
    );

    expect(problems).toHaveLength(2);
    expect(problems[0]!.actions).toEqual([
      { title: "Replace with p-2", fixes: [{ range: [28, 37], text: "p-2" }] },
    ]);
    expect(problems[1]!.actions).toEqual([]);
  });
});
