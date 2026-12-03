export interface ParseHttpUrlOptions {
  allowQueryOrHash?: boolean;
  maxLength?: number;
}

/** An absolute HTTP(S) URL without credentials, or `null`. */
export function parseHttpUrl(raw: string, options: ParseHttpUrlOptions = {}): URL | null {
  const { allowQueryOrHash = false, maxLength = allowQueryOrHash ? 8192 : 2048 } = options;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  const parsed = URL.parse(trimmed);
  if (!parsed) return null;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname || parsed.username || parsed.password) return null;
  if (!allowQueryOrHash && (parsed.search || parsed.hash)) return null;
  return parsed;
}

export class ResponseTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Response exceeded maximum allowed size of ${maxBytes} bytes`);
    this.name = "ResponseTooLargeError";
  }
}

export async function readJsonResponse(response: Response, maxBytes: number): Promise<unknown> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel();
      throw new ResponseTooLargeError(maxBytes);
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new ResponseTooLargeError(maxBytes);
    }
    return JSON.parse(text);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new ResponseTooLargeError(maxBytes);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder("utf-8").decode(combined);
  return JSON.parse(text);
}
