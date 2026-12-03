import { ORPCError } from "@orpc/server";
import type { AnyTextAdapter, ReasoningLevel, UIMessage } from "@tanstack/ai";
import { ANTHROPIC_MODELS, createAnthropicChat } from "@tanstack/ai-anthropic";
import { GEMINI_MODELS, createGeminiChat } from "@tanstack/ai-gemini";
import { createGeminiTextInteractions } from "@tanstack/ai-gemini/experimental";
import { OPENAI_CHAT_MODELS, createOpenaiChat } from "@tanstack/ai-openai";
import { openaiCompatibleText } from "@tanstack/ai-openai/compatible";
import { eq } from "drizzle-orm";

import type { Secrets } from "#main/api/context.ts";
import { decryptSecret } from "#main/api/secrets.ts";
import type { Database } from "#main/db/index.ts";
import { models, providers } from "#main/db/schema.ts";
import { extractMessageText, PROVIDER_DEFAULTS, type ReasoningEffort } from "#main/shared.ts";

export interface ChatTarget {
  provider: typeof providers.$inferSelect;
  model: typeof models.$inferSelect;
}

export function loadTarget(db: Database, modelId: string): ChatTarget {
  const row = db
    .select({ model: models, provider: providers })
    .from(models)
    .innerJoin(providers, eq(models.providerId, providers.id))
    .where(eq(models.id, modelId))
    .get();
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Model not found" });
  return row;
}

export async function createChatOptions(
  target: ChatTarget,
  secrets: Secrets,
  effort: ReasoningEffort | null,
  messages: UIMessage[],
  db?: Database,
): Promise<{
  adapter: AnyTextAdapter;
  messages: UIMessage[];
  reasoning?: ReasoningLevel;
  modelOptions?: Record<string, unknown>;
}> {
  const { provider, model } = target;
  const spec = PROVIDER_DEFAULTS[provider.kind];
  const apiKey = provider.apiKey
    ? await decryptSecret(
        secrets,
        provider.apiKey,
        db
          ? (nextCipher) => {
              db.update(providers)
                .set({ apiKey: nextCipher })
                .where(eq(providers.id, provider.id))
                .run();
            }
          : undefined,
      )
    : "";

  if (!apiKey && spec.requiresApiKey) {
    throw new ORPCError("BAD_REQUEST", {
      message: `API key is required for "${provider.name}". Add one in Settings.`,
    });
  }

  const baseURL = provider.baseUrl ?? undefined;
  const catalog: readonly string[] = provider.kind.startsWith("openai")
    ? OPENAI_CHAT_MODELS
    : provider.kind === "anthropic"
      ? ANTHROPIC_MODELS
      : GEMINI_MODELS;
  // The compatible adapter behind `openai-chat` has no model catalog, so it takes the effort as
  // a raw option for every model.
  const known = provider.kind !== "openai-chat" && catalog.includes(model.name);
  let adapter: AnyTextAdapter;
  let reasoning: ReasoningLevel | undefined;
  const modelOptions: Record<string, unknown> = {};
  const customEffort = effort && effort !== "none" && !known ? effort : null;

  switch (provider.kind) {
    case "openai-chat": {
      // The compatible adapter also reads the thinking that DeepSeek, Qwen, Kimi and others
      // stream on `delta.reasoning_content`. Keyless local servers (Ollama, LM Studio, vLLM)
      // pass a sentinel to satisfy the OpenAI SDK while stripping the Authorization header.
      const keylessFetch = !apiKey
        ? (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
            const headers = new Headers(init?.headers);
            headers.delete("authorization");
            return globalThis.fetch(input, { ...init, headers });
          }
        : undefined;
      adapter = openaiCompatibleText(model.name, {
        baseURL: baseURL ?? spec.baseUrl,
        apiKey: apiKey || "no-key",
        ...(keylessFetch ? { fetch: keylessFetch } : {}),
      });
      if (customEffort)
        modelOptions.reasoning_effort = customEffort === "max" ? "xhigh" : customEffort;
      break;
    }
    case "openai-responses":
      adapter = createOpenaiChat(model.name as (typeof OPENAI_CHAT_MODELS)[number], apiKey, {
        baseURL,
      });
      if (customEffort)
        modelOptions.reasoning = {
          effort: customEffort === "max" ? "xhigh" : customEffort,
          summary: "auto",
        };
      break;
    case "anthropic":
      adapter = createAnthropicChat(model.name as (typeof ANTHROPIC_MODELS)[number], apiKey, {
        baseURL,
        ...(customEffort
          ? {
              fetch: (input, init) => {
                if (typeof init?.body === "string") {
                  const body = JSON.parse(init.body);
                  body.thinking = { type: "adaptive", display: "summarized" };
                  body.output_config = {
                    ...body.output_config,
                    effort: customEffort === "minimal" ? "low" : customEffort,
                  };
                  init = { ...init, body: JSON.stringify(body) };
                }
                return globalThis.fetch(input, init);
              },
            }
          : {}),
      });
      break;
    case "gemini":
      adapter = createGeminiChat(model.name as (typeof GEMINI_MODELS)[number], apiKey, { baseURL });
      if (customEffort)
        modelOptions.thinkingConfig = {
          includeThoughts: true,
          thinkingLevel: (
            {
              minimal: "MINIMAL",
              low: "LOW",
              medium: "MEDIUM",
              high: "HIGH",
              xhigh: "HIGH",
              max: "HIGH",
            } as const
          )[customEffort],
        };
      break;
    case "gemini-interactions": {
      adapter = createGeminiTextInteractions(model.name as (typeof GEMINI_MODELS)[number], apiKey, {
        baseURL,
      });
      if (customEffort)
        modelOptions.generation_config = {
          thinking_level: (
            {
              minimal: "minimal",
              low: "low",
              medium: "medium",
              high: "high",
              xhigh: "high",
              max: "high",
            } as const
          )[customEffort],
          thinking_summaries: "auto",
        };
      const last = messages.findLast((message) => message.role === "assistant");
      const aio = last?.metadata?.aio as
        | { providerId?: string; interactionId?: string }
        | undefined;
      if (aio?.providerId === provider.id && aio.interactionId)
        modelOptions.previous_interaction_id = aio.interactionId;
      else if (messages.length > 1) {
        const newest = messages[messages.length - 1]!;
        const prior = messages
          .slice(0, -1)
          .map(
            (message) =>
              `${message.role === "user" ? "User" : "Assistant"}: ${extractMessageText(message)}`,
          )
          .join("\n\n");
        messages = [
          {
            ...newest,
            role: "user",
            parts: [
              {
                type: "text",
                content: `Conversation so far:\n\n${prior}\n\n---\n\n${extractMessageText(newest)}`,
              },
            ],
          },
        ];
      }
      break;
    }
  }
  if (effort && known) reasoning = effort === "none" ? "off" : effort;
  return {
    adapter,
    messages,
    ...(reasoning ? { reasoning } : {}),
    ...(Object.keys(modelOptions).length ? { modelOptions } : {}),
  };
}
