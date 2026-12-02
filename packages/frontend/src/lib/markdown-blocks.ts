const referenceDefPattern = /^ {0,3}\[[^\]]+\]:[ \t]/m;
const fencePattern = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Splits Markdown into independent top-level block segments at blank lines outside code fences
 * and display math blocks. During streaming, every settled segment keeps an identical string
 * identity so Solid skips re-parsing, re-highlighting, and overwriting settled DOM nodes.
 */
export function splitMarkdownSegments(text: string): string[] {
  if (!text) return [];
  // Reference-style link definitions can live anywhere in the document; parse as one document.
  if (referenceDefPattern.test(text)) return [text];

  const lines = text.split("\n");
  const segments: string[] = [];
  let start = 0;
  let fenceChar: "`" | "~" | null = null;
  let fenceLen = 0;
  let mathClosing: "$$" | "\\]" | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();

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

    if (mathClosing) {
      if (trimmed === mathClosing || trimmed.endsWith(mathClosing)) {
        mathClosing = null;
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

    const mathMatch = /^ {0,3}(\$\$(?!\$)|\\\[)(.*)$/.exec(line);
    if (mathMatch) {
      const closing = mathMatch[1] === "$$" ? "$$" : "\\]";
      const rest = mathMatch[2]!.trim();
      if (!rest || !rest.includes(closing)) {
        mathClosing = closing;
        continue;
      }
    }

    if (trimmed === "" && i > start) {
      // Keep indented continuation lines (e.g. loose lists) attached to the same block.
      const next = lines[i + 1];
      if (next !== undefined && /^(?: {2,}|\t)/.test(next)) continue;

      const chunk = lines.slice(start, i).join("\n");
      if (chunk.trim()) segments.push(chunk);
      start = i + 1;
    }
  }

  const tail = lines.slice(start).join("\n");
  if (tail.trim()) segments.push(tail);
  return segments;
}
