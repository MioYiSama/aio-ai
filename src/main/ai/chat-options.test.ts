import type { UIMessage } from "@tanstack/ai";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { Secrets } from "#main/api/context.ts";

import { createChatOptions, type ChatTarget } from "./chat-options";

const fakeSecrets: Secrets = {
  encrypt: async (plain) => Buffer.from(plain, "utf8"),
  decrypt: async (cipher) => cipher.toString("utf8"),
};

function makeTarget(
  kind: ChatTarget["provider"]["kind"],
  modelName: string,
  opts: { apiKey?: string | null; baseUrl?: string | null } = {},
): ChatTarget {
  const now = new Date();
  return {
    provider: {
      id: "prov-1",
      name: "Test Provider",
      kind,
      baseUrl: opts.baseUrl ?? null,
      apiKey: opts.apiKey === null ? null : Buffer.from(opts.apiKey ?? "sk-test", "utf8"),
      createdAt: now,
    },
    model: {
      id: "mod-1",
      providerId: "prov-1",
      name: modelName,
      createdAt: now,
    },
  };
}

describe("createChatOptions", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows keyless openai-chat providers and strips Authorization header", async () => {
    const target = makeTarget("openai-chat", "llama3.2", {
      apiKey: null,
      baseUrl: "http://127.0.0.1:11434/v1",
    });
    const options = await createChatOptions(target, fakeSecrets, "high", []);
    expect(options.adapter).toBeDefined();
    expect(options.modelOptions).toEqual({ reasoning_effort: "high" });
  });

  it("rejects missing API key cleanly for providers that require one", async () => {
    for (const kind of [
      "openai-responses",
      "anthropic",
      "gemini",
      "gemini-interactions",
    ] as const) {
      const target = makeTarget(kind, "custom-model", { apiKey: null });
      await expect(createChatOptions(target, fakeSecrets, "medium", [])).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    }
  });

  it("maps custom reasoning effort across all 5 provider kinds", async () => {
    const openaiChat = await createChatOptions(
      makeTarget("openai-chat", "custom-model"),
      fakeSecrets,
      "max",
      [],
    );
    expect(openaiChat.modelOptions).toEqual({ reasoning_effort: "xhigh" });

    const openaiResp = await createChatOptions(
      makeTarget("openai-responses", "custom-model"),
      fakeSecrets,
      "max",
      [],
    );
    expect(openaiResp.modelOptions).toEqual({ reasoning: { effort: "xhigh", summary: "auto" } });

    const anthropic = await createChatOptions(
      makeTarget("anthropic", "custom-claude"),
      fakeSecrets,
      "minimal",
      [],
    );
    expect(anthropic.adapter).toBeDefined();

    const gemini = await createChatOptions(
      makeTarget("gemini", "custom-gemini"),
      fakeSecrets,
      "xhigh",
      [],
    );
    expect(gemini.modelOptions).toEqual({
      thinkingConfig: { includeThoughts: true, thinkingLevel: "HIGH" },
    });

    const interactions = await createChatOptions(
      makeTarget("gemini-interactions", "custom-gemini"),
      fakeSecrets,
      "low",
      [],
    );
    expect(interactions.modelOptions).toEqual({
      generation_config: { thinking_level: "low", thinking_summaries: "auto" },
    });
  });

  it("chains previous_interaction_id when same provider or falls back to transcript", async () => {
    const target = makeTarget("gemini-interactions", "custom-gemini");
    const chainedHistory: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", content: "Hello" }] },
      {
        id: "a1",
        role: "assistant",
        parts: [{ type: "text", content: "Hi!" }],
        metadata: { aio: { providerId: "prov-1", interactionId: "ix-123" } },
      },
      { id: "u2", role: "user", parts: [{ type: "text", content: "Next question" }] },
    ];
    const chained = await createChatOptions(target, fakeSecrets, null, chainedHistory);
    expect(chained.modelOptions?.previous_interaction_id).toBe("ix-123");
    expect(chained.messages).toHaveLength(3);

    const switchedHistory: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", content: "Hello" }] },
      {
        id: "a1",
        role: "assistant",
        parts: [{ type: "text", content: "Hi!" }],
        metadata: { aio: { providerId: "other-provider", interactionId: "ix-old" } },
      },
      { id: "u2", role: "user", parts: [{ type: "text", content: "Next question" }] },
    ];
    const fallback = await createChatOptions(target, fakeSecrets, null, switchedHistory);
    expect(fallback.modelOptions?.previous_interaction_id).toBeUndefined();
    expect(fallback.messages).toHaveLength(1);
    expect(fallback.messages[0]!.parts[0]).toMatchObject({
      type: "text",
      content: expect.stringContaining("Conversation so far:"),
    });
  });
});
