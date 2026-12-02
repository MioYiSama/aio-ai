import type { Fix, Location } from "@oxlint/plugins";

export interface Problem {
  code: string;
  message: string;
  loc: Location;
  actions: { title: string; fixes: Fix[] }[];
}

export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface Diagnostic {
  code: string;
  message: string;
  range: Range;
}

export interface CodeAction {
  title: string;
  edit?: { changes?: Record<string, { range: Range; newText: string }[]> };
}

export class LspFrameParser {
  #buffer: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): unknown[] {
    this.#buffer = this.#buffer.length === 0 ? chunk : Buffer.concat([this.#buffer, chunk]);
    const messages: unknown[] = [];
    for (;;) {
      const headerEnd = this.#buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) break;
      const header = this.#buffer.toString("ascii", 0, headerEnd);
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.#buffer = Buffer.alloc(0);
        throw new Error(`Invalid LSP header without Content-Length: ${JSON.stringify(header)}`);
      }
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (this.#buffer.length < bodyStart + length) break;
      const body = this.#buffer.toString("utf8", bodyStart, bodyStart + length);
      this.#buffer = this.#buffer.subarray(bodyStart + length);
      messages.push(JSON.parse(body));
    }
    return messages;
  }
}

export function computeLineStarts(text: string): number[] {
  const lineStarts = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) {
    lineStarts.push(i + 1);
  }
  return lineStarts;
}

export function toProblems(
  uri: string,
  text: string,
  diagnostics: Diagnostic[],
  actions: (CodeAction[] | null | undefined)[],
): Problem[] {
  const lineStarts = computeLineStarts(text);
  const offsetAt = (pos: Position) => {
    const start = lineStarts[pos.line];
    if (start === undefined) return text.length;
    return Math.min(text.length, start + pos.character);
  };

  return diagnostics.map(({ code, message, range: { start, end } }, i) => {
    const list = actions[i] ?? [];
    const mappedActions: { title: string; fixes: Fix[] }[] = [];
    for (const action of list) {
      const edits = action.edit?.changes?.[uri];
      if (!edits?.length) continue;
      mappedActions.push({
        title: action.title,
        fixes: edits.map(({ range, newText }) => ({
          range: [offsetAt(range.start), offsetAt(range.end)],
          text: newText,
        })),
      });
    }
    return {
      code,
      message,
      loc: {
        start: { line: start.line + 1, column: start.character },
        end: { line: end.line + 1, column: end.character },
      },
      actions: mappedActions,
    };
  });
}
