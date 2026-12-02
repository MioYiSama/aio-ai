import * as v from "valibot";

import { PROVIDER_KINDS, REASONING_EFFORTS } from "./shared";

const PRINTABLE_ASCII_RE = /^[\x21-\x7e]+$/;

export interface ParseHttpUrlOptions {
  allowQueryOrHash?: boolean;
  maxLength?: number;
}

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

export const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "ID is required"),
  v.maxLength(128, "ID is too long"),
);

export const nonEmptyText = (label: string, maxLength: number) =>
  v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, `${label} is empty`),
    v.maxLength(maxLength, `${label} is too long`),
  );

export const apiKeySchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "API key is empty"),
  v.maxLength(4096, "API key is too long"),
  v.regex(PRINTABLE_ASCII_RE, "API key must contain only printable ASCII characters"),
);

export const optionalApiKeySchema = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(4096, "API key is too long"),
  v.check(
    (value) => value === "" || PRINTABLE_ASCII_RE.test(value),
    "API key must contain only printable ASCII characters",
  ),
);

export const baseUrlSchema = v.pipe(
  v.nullable(v.string()),
  v.transform((value) => {
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }),
  v.check(
    (value) => value === null || parseHttpUrl(value, { allowQueryOrHash: false }) !== null,
    "Invalid base URL; use an HTTP(S) URL without credentials, query parameters, or fragments",
  ),
);

export const providerKindSchema = v.picklist(PROVIDER_KINDS, "Invalid provider kind");
export const reasoningEffortSchema = v.picklist(REASONING_EFFORTS, "Invalid reasoning effort");
