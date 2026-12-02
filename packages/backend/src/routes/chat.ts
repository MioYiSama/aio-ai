import { ORPCError } from "@orpc/server";
import { chat, StreamProcessor, type UIMessage } from "@tanstack/ai";
import { eq } from "drizzle-orm";
import * as v from "valibot";

import { createChatOptions, loadTarget } from "../ai";
import { base } from "../context";
import { getSettingsRow } from "../db";
import { conversations, messages, settings } from "../db/schema";
import { decryptSecret } from "../secrets";
import { idSchema, nonEmptyText } from "../validation";
import {
  createDeepSeekWebTools,
  deepSeekToolReplay,
  extractAllowedUrlsFromMessages,
} from "../web-tools";
import { listMessages } from "./messages";

const sendInput = v.object({
  conversationId: idSchema,
  message: v.object({
    id: idSchema,
    text: nonEmptyText("Message", 200_000),
  }),
});

export default {
  send: base.input(sendInput).handler(async function* ({
    input,
    context: { db, secrets },
    signal,
  }) {
    const conversation = db
      .select()
      .from(conversations)
      .where(eq(conversations.id, input.conversationId))
      .get();
    if (!conversation) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
    if (!conversation.modelId) throw new ORPCError("BAD_REQUEST", { message: "No model selected" });

    const target = loadTarget(db, conversation.modelId);

    const existingRow = db
      .select({ id: messages.id, conversationId: messages.conversationId })
      .from(messages)
      .where(eq(messages.id, input.message.id))
      .get();
    if (existingRow && existingRow.conversationId !== conversation.id) {
      throw new ORPCError("CONFLICT", {
        message: "Message ID already belongs to another conversation",
      });
    }

    const history = listMessages(db, conversation.id);
    const userMessage: UIMessage = {
      id: input.message.id,
      role: "user",
      parts: [{ type: "text", content: input.message.text }],
      createdAt: new Date(),
    };
    const isRetry = existingRow !== undefined;
    const all = isRetry ? history : [...history, userMessage];

    // Resolve provider credentials before inserting the user message so a broken or missing
    // API key never leaves an orphaned user message in the database.
    const options = await createChatOptions(target, secrets, conversation.reasoningEffort, all, db);

    const webService = getSettingsRow(db);
    let tools: ReturnType<typeof createDeepSeekWebTools> | undefined;
    if (webService?.deepseekWebApiKey) {
      try {
        const webApiKey = await decryptSecret(
          secrets,
          webService.deepseekWebApiKey,
          (nextCipher) => {
            db.update(settings)
              .set({ deepseekWebApiKey: nextCipher })
              .where(eq(settings.id, 1))
              .run();
          },
        );
        tools = createDeepSeekWebTools(webApiKey, {
          allowedUrls: extractAllowedUrlsFromMessages(all),
        });
      } catch (error) {
        // An undecryptable web-service key must not break chats across unrelated providers.
        console.warn(
          "[chat] Disabling DeepSeek web tools because key could not be unlocked:",
          error,
        );
      }
    }

    if (!isRetry) {
      db.insert(messages)
        .values({ ...userMessage, conversationId: conversation.id })
        .onConflictDoNothing()
        .run();
    }

    const abortController = new AbortController();
    const abort = () => abortController.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });

    const processor = new StreamProcessor({ initialMessages: all });
    processor.prepareAssistantMessage();
    let interactionId: string | undefined;
    let completed = false;
    const persisted = new Set(all.map((message) => message.id));

    const persistMessages = (includeInteractionId: boolean) => {
      const pending = processor
        .getMessages()
        .filter((message) => !persisted.has(message.id) && message.parts.length > 0);
      if (pending.length === 0) return;
      db.transaction((tx) => {
        for (const message of pending) {
          tx.insert(messages)
            .values({
              id: message.id,
              conversationId: conversation.id,
              role: message.role,
              parts: message.parts,
              createdAt: new Date(),
              metadata: {
                ...message.metadata,
                aio: {
                  providerId: target.provider.id,
                  modelId: target.model.id,
                  ...(includeInteractionId && interactionId ? { interactionId } : {}),
                },
              },
            })
            .onConflictDoNothing()
            .run();
          persisted.add(message.id);
        }
      });
    };

    try {
      const provider = target.provider;
      const nativeDeepSeek =
        provider.kind === "openai-chat" &&
        provider.baseUrl &&
        URL.parse(provider.baseUrl)?.hostname === "api.deepseek.com";
      for await (const chunk of chat({
        ...options,
        threadId: conversation.id,
        abortController,
        tools,
        middleware:
          tools &&
          (provider.kind === "gemini-interactions"
            ? [
                {
                  onConfig(context, config) {
                    if (context.phase === "beforeModel" && interactionId)
                      return {
                        modelOptions: {
                          ...config.modelOptions,
                          previous_interaction_id: interactionId,
                        },
                      };
                  },
                },
              ]
            : nativeDeepSeek
              ? [deepSeekToolReplay]
              : undefined),
      })) {
        processor.processChunk(chunk);
        if (
          chunk.type === "CUSTOM" &&
          String(chunk.name) === "gemini.interactionId" &&
          chunk.value &&
          typeof chunk.value === "object" &&
          "interactionId" in chunk.value &&
          typeof chunk.value.interactionId === "string"
        )
          interactionId = chunk.value.interactionId;
        if (chunk.type === "RUN_FINISHED" && !abortController.signal.aborted) {
          // Commit assistant output before yielding RUN_FINISHED so client onFinish hooks
          // (such as title generation) always observe the persisted assistant row.
          processor.finalizeStream();
          persistMessages(true);
        }
        yield chunk;
      }
      completed = !abortController.signal.aborted;
    } finally {
      signal?.removeEventListener("abort", abort);
      processor.finalizeStream();
      persistMessages(completed);
    }
  }),
};
