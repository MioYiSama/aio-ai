import path from "node:path";

/**
 * Resolves an `app://renderer/...` request URL to a file path strictly inside `rendererRoot`.
 * Extensionless routes, malformed percent-encoding, and traversal attempts fall back to `index.html`.
 */
export function resolveAppProtocolPath(rendererRoot: string, requestUrl: string): string {
  const indexFile = path.join(rendererRoot, "index.html");
  const parsed = URL.parse(requestUrl);
  if (!parsed) return indexFile;

  // Inspect the raw URL path before WHATWG URL normalization collapses `%2e%2e` dot segments.
  const schemeEnd = requestUrl.indexOf("://");
  const afterAuthority =
    schemeEnd === -1 ? "" : requestUrl.slice(schemeEnd + 3).replace(/^[^/?#]*/, "");
  const rawPathname = afterAuthority.split(/[?#]/, 1)[0] ?? "";

  let decodedRaw: string;
  let pathname: string;
  try {
    decodedRaw = decodeURIComponent(rawPathname);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return indexFile;
  }
  if (decodedRaw.includes("\0") || pathname.includes("\0")) return indexFile;
  if (decodedRaw.split(/[\\/]/).includes("..") || pathname.split(/[\\/]/).includes("..")) {
    return indexFile;
  }

  const file = path.resolve(rendererRoot, pathname.replace(/^[\\/]+/, ""));
  const rel = path.relative(rendererRoot, file);
  const inside = rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  if (!inside || !path.extname(file)) return indexFile;
  return file;
}

export function parseExternalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 8192) return null;
  const parsed = URL.parse(trimmed);
  if (!parsed) return null;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname) return null;
  return parsed.href;
}
