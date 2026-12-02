import { ORPCError } from "@orpc/server";

import { readJsonResponse, ResponseTooLargeError } from "./http";
import { PROVIDER_DEFAULTS, type ProviderKind } from "./shared";
import { parseHttpUrl } from "./validation";

const TIMEOUT_MS = 30_000;
const MAX_MODEL_PAGES = 50;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

type Provider = { kind: ProviderKind; baseUrl: string | null };
type ModelPage = {
  data?: { id?: unknown }[];
  models?: { name?: unknown; supportedGenerationMethods?: unknown }[];
  has_more?: boolean;
  last_id?: unknown;
  nextPageToken?: unknown;
};

export async function listRemoteModels(provider: Provider, apiKey: string, signal?: AbortSignal) {
  const gemini = provider.kind === "gemini" || provider.kind === "gemini-interactions";
  const anthropic = provider.kind === "anthropic";
  const spec = PROVIDER_DEFAULTS[provider.kind];
  const url = parseHttpUrl(provider.baseUrl ?? spec.baseUrl, { allowQueryOrHash: false });
  if (!url) {
    throw new ORPCError("BAD_REQUEST", {
      message:
        "Invalid provider base URL; use an HTTP(S) URL without credentials or query parameters",
    });
  }
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${spec.modelsPath}`;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (gemini) {
    if (apiKey) headers["x-goog-api-key"] = apiKey;
  } else if (anthropic) {
    if (apiKey) headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const ids = new Set<string>();
  const cursors = new Set<string>();
  try {
    for (let pageCount = 0; pageCount < MAX_MODEL_PAGES; pageCount++) {
      const response = await fetch(url, { headers, signal: requestSignal, redirect: "error" });
      if (!response.ok) {
        await response.body?.cancel();
        const detail =
          response.status === 401 || response.status === 403
            ? "Check the saved API key and its permissions."
            : response.status === 429
              ? "The provider rate limit was reached; try again later."
              : "Check the provider base URL and service status.";
        throw new ORPCError("BAD_GATEWAY", {
          message: `Model listing failed (HTTP ${response.status}). ${detail}`,
        });
      }
      const page = (await readJsonResponse(response, MAX_RESPONSE_BYTES)) as ModelPage;
      const entries = gemini ? page?.models : page?.data;
      if (!Array.isArray(entries))
        throw new ORPCError("BAD_GATEWAY", {
          message: "Provider returned an invalid model list. Check the provider base URL.",
        });
      for (const entry of entries) {
        if (!entry || typeof entry !== "object") continue;
        if (gemini) {
          const model = entry as NonNullable<ModelPage["models"]>[number];
          if (
            typeof model.name !== "string" ||
            !model.name.startsWith("models/") ||
            !Array.isArray(model.supportedGenerationMethods) ||
            !model.supportedGenerationMethods.includes("generateContent")
          )
            continue;
          const id = model.name.slice("models/".length).trim();
          if (id && !/(?:^|-)(?:image|audio|tts|live)(?:-|$)/i.test(id)) ids.add(id);
        } else {
          const id = (entry as NonNullable<ModelPage["data"]>[number]).id;
          if (typeof id === "string" && id.trim()) ids.add(id.trim());
        }
      }
      const cursor = gemini
        ? page.nextPageToken
        : anthropic && page.has_more
          ? page.last_id
          : undefined;
      if (anthropic && page.has_more && (typeof cursor !== "string" || !cursor))
        throw new ORPCError("BAD_GATEWAY", {
          message: "Provider returned an invalid model pagination cursor.",
        });
      if (cursor === undefined || cursor === null || cursor === "") break;
      if (typeof cursor !== "string" || cursors.has(cursor))
        throw new ORPCError("BAD_GATEWAY", {
          message: "Provider returned an invalid model pagination cursor.",
        });
      cursors.add(cursor);
      url.searchParams.set(gemini ? "pageToken" : "after_id", cursor);
    }
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    if (error instanceof ResponseTooLargeError) {
      throw new ORPCError("BAD_GATEWAY", {
        message: "Provider returned an oversized model list response.",
      });
    }
    if (signal?.aborted) throw signal.reason;
    if (timeout.aborted)
      throw new ORPCError("GATEWAY_TIMEOUT", {
        message: "Model listing timed out. Check the provider connection and try again.",
      });
    throw new ORPCError("BAD_GATEWAY", {
      message: "Could not retrieve the provider's model list. Check the base URL and connection.",
    });
  }
  return [...ids].sort();
}
