import { ORPCError, type } from "@orpc/server";
import { chat, StreamProcessor, type UIMessage } from "@tanstack/ai";
import { eq } from "drizzle-orm";

import { createChatOptions, loadTarget } from "../ai";
import { base } from "../context";
import { conversations, messages, settings } from "../db/schema";
import { createDeepSeekWebTools, deepSeekToolReplay } from "../web-tools";
import { listMessages } from "./messages";

export default {
  send: base
    .input(type<{ conversationId: string; message: { id: string; text: string } }>())
    .handler(async function* ({ input, context: { db, secrets }, signal }) {
      const conversation = db
        .select()
        .from(conversations)
        .where(eq(conversations.id, input.conversationId))
        .get();
      if (!conversation) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      if (!conversation.modelId)
        throw new ORPCError("BAD_REQUEST", { message: "No model selected" });
      const target = loadTarget(db, conversation.modelId);
      const text = input.message.text.trim();
      if (!text) throw new ORPCError("BAD_REQUEST", { message: "Message is empty" });
      const history = listMessages(db, conversation.id);
      const userMessage: UIMessage = {
        id: input.message.id,
        role: "user",
        parts: [{ type: "text", content: text }],
        createdAt: new Date(),
      };
      db.insert(messages)
        .values({ ...userMessage, conversationId: conversation.id })
        .onConflictDoNothing()
        .run();
      const all = [...history, userMessage];
      const abortController = new AbortController();
      const abort = () => abortController.abort();
      if (signal?.aborted) abort();
      else signal?.addEventListener("abort", abort, { once: true });
      const processor = new StreamProcessor({ initialMessages: all });
      processor.prepareAssistantMessage();
      let interactionId: string | undefined;
      try {
        const options = await createChatOptions(target, secrets, conversation.reasoningEffort, all);
        const webService = db
          .select({ apiKey: settings.deepseekWebApiKey })
          .from(settings)
          .where(eq(settings.id, 1))
          .get();
        const tools = webService?.apiKey
          ? createDeepSeekWebTools(await secrets.decrypt(webService.apiKey))
          : undefined;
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
          yield chunk;
        }
      } finally {
        signal?.removeEventListener("abort", abort);
        processor.finalizeStream();
        const existing = new Set(all.map((message) => message.id));
        for (const message of processor.getMessages()) {
          if (!existing.has(message.id) && message.parts.length)
            db.insert(messages)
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
                    ...(interactionId && { interactionId }),
                  },
                },
              })
              .onConflictDoNothing()
              .run();
        }
      }
    }),
};
