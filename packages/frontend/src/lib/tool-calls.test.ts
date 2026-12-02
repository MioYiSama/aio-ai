import type { ToolCallPart, UIMessage } from "@tanstack/ai-client";
import { describe, expect, it } from "vite-plus/test";

import { fileLanguage, parseReadOutput, toolResult } from "./tool-calls";

describe("tool calls", () => {
  it("parses read output back into file lines", () => {
    expect(parseReadOutput("2\t2\n\n(Showing lines 2-2 of 3. Use offset 3 to continue.)")).toEqual({
      startLine: 2,
      endLine: 2,
      code: "2",
    });
    expect(parseReadOutput("1\tconst a = 1;\n2\t\n3\t\tindented")).toEqual({
      startLine: 1,
      endLine: 3,
      code: "const a = 1;\n\n\tindented",
    });
    expect(parseReadOutput("b/")).toBeNull();
    expect(parseReadOutput("(empty file)")).toBeNull();
    expect(parseReadOutput("1\ta\n3\tb")).toBeNull();
  });

  it("falls back to the tool-result part for the output", () => {
    const part: ToolCallPart = {
      type: "tool-call",
      id: "call-1",
      name: "bash",
      arguments: '{"command":"ls"}',
      state: "input-complete",
    };
    const message: UIMessage = {
      id: "m1",
      role: "assistant",
      parts: [
        part,
        {
          type: "tool-result",
          toolCallId: "call-1",
          content: '{"exitCode":0,"timedOut":false,"output":"a"}',
          state: "complete",
        },
      ],
    };
    expect(toolResult(message, part)).toEqual({
      output: { exitCode: 0, timedOut: false, output: "a" },
      error: undefined,
    });

    const failed: UIMessage = {
      ...message,
      parts: [
        part,
        { type: "tool-result", toolCallId: "call-1", content: "", state: "error", error: "boom" },
      ],
    };
    expect(toolResult(failed, part).error).toBe("boom");
  });

  it("derives the language from a file name", () => {
    expect(fileLanguage("src/A.TS")).toBe("ts");
    expect(fileLanguage("Dockerfile")).toBe("dockerfile");
    expect(fileLanguage("C:\\proj\\main.rs")).toBe("rs");
  });
});
