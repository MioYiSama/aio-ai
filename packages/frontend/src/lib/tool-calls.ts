import type { ToolCallPart, ToolResultPart, UIMessage } from "@tanstack/ai-client";

/** Tool calls the chat renders as cards. */
export const TOOL_NAMES = new Set(["read", "write", "edit", "bash", "search", "fetch"]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The call's arguments once they parse; `undefined` while they still stream. */
export function toolInput(part: ToolCallPart): Record<string, unknown> | undefined {
  if (isRecord(part.input)) return part.input;
  try {
    const parsed: unknown = JSON.parse(part.arguments);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The call's output, from the part itself or its tool-result part. Objects arrive as JSON text
 * and strings raw. `error` is set when the call failed, and is "" when there is no message.
 */
export function toolResult(
  message: UIMessage,
  part: ToolCallPart,
): { output: unknown; error: string | undefined } {
  const result = message.parts.find(
    (other): other is ToolResultPart =>
      other.type === "tool-result" && other.toolCallId === part.id,
  );
  let output: unknown = part.output;
  if (output === undefined && result) {
    output = result.content;
    if (typeof result.content === "string") {
      try {
        const parsed: unknown = JSON.parse(result.content);
        if (typeof parsed === "object" && parsed !== null) output = parsed;
      } catch {
        // A plain string result.
      }
    }
  }
  const outputError =
    isRecord(output) && typeof output.error === "string" ? output.error : undefined;
  const failed = part.state === "error" || result?.state === "error" || outputError !== undefined;
  return { output, error: failed ? result?.error || outputError || "" : undefined };
}

const readTrailer = /\n\n\(Showing lines \d+-\d+ of \d+\. Use offset \d+ to continue\.\)$/;

/** Splits the read tool's numbered lines back into file text; null for anything else. */
export function parseReadOutput(
  text: string,
): { startLine: number; endLine: number; code: string } | null {
  const lines: string[] = [];
  let startLine = 0;
  for (const line of text.replace(readTrailer, "").split("\n")) {
    const match = /^(\d+)\t(.*)$/s.exec(line);
    if (!match) return null;
    const number = Number(match[1]);
    if (lines.length === 0) startLine = number;
    else if (number !== startLine + lines.length) return null;
    lines.push(match[2]!);
  }
  return { startLine, endLine: startLine + lines.length - 1, code: lines.join("\n") };
}

/** The extension of a path, or its whole name when it has none (`Dockerfile`). */
export function fileLanguage(path: string): string {
  const name = path.split(/[/\\]/).at(-1)!.toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot === -1 ? name : name.slice(dot + 1);
}

/** Lines in a text; a final newline does not start another line. */
export function countLines(text: string): number {
  if (text === "") return 0;
  const count = text.split("\n").length;
  return text.endsWith("\n") ? count - 1 : count;
}
