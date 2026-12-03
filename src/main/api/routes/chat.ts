import { ORPCError } from "@orpc/server";
import {
  chat,
  combineStrategies,
  maxIterations,
  StreamProcessor,
  untilFinishReason,
  type AnyServerTool,
  type UIMessage,
} from "@tanstack/ai";
import { eq } from "drizzle-orm";
import * as v from "valibot";

import { createChatOptions, loadTarget } from "#main/ai/chat-options.ts";
import { trackReplyStats } from "#main/ai/reply-stats.ts";
import {
  createDeepSeekWebTools,
  deepSeekToolReplay,
  extractAllowedUrlsFromMessages,
} from "#main/ai/web-tools.ts";
import { createWorkspaceTools, workspaceSystemPrompt } from "#main/ai/workspace-tools.ts";
import { base } from "#main/api/context.ts";
import { decryptSecret } from "#main/api/secrets.ts";
import { idSchema, nonEmptyText } from "#main/api/validation.ts";
import { getSettingsRow } from "#main/db/index.ts";
import { conversations, messages, projects, settings } from "#main/db/schema.ts";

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
    const startedAt = Date.now();
    const conversation = db
      .select()
      .from(conversations)
      .where(eq(conversations.id, input.conversationId))
      .get();
    if (!conversation) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
    if (!conversation.modelId) throw new ORPCError("BAD_REQUEST", { message: "No model selected" });
    const project = conversation.projectId
      ? db.select().from(projects).where(eq(projects.id, conversation.projectId)).get()
      : undefined;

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
    let webTools: AnyServerTool[] = [];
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
        webTools = createDeepSeekWebTools(webApiKey, {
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
    const tools: AnyServerTool[] = [
      ...(project ? createWorkspaceTools(project.path) : []),
      ...webTools,
    ];
    const hasTools = tools.length > 0;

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
    const trackStats = trackReplyStats(startedAt);

    const persistMessages = (includeInteractionId: boolean) => {
      const pending = processor
        .getMessages()
        .filter((message) => !persisted.has(message.id) && message.parts.length > 0);
      if (pending.length === 0) return;
      db.transaction((tx) => {
        // Deleted while the reply streamed: its messages have nowhere to go.
        if (
          !tx
            .select({ id: conversations.id })
            .from(conversations)
            .where(eq(conversations.id, conversation.id))
            .get()
        )
          return;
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
                  ...message.metadata?.aio,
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
        tools: hasTools ? tools : undefined,
        ...(project
          ? {
              systemPrompts: [workspaceSystemPrompt(project.path)],
              agentLoopStrategy: combineStrategies([
                maxIterations(100),
                untilFinishReason(["length"]),
              ]),
            }
          : {}),
        middleware: !hasTools
          ? undefined
          : provider.kind === "gemini-interactions"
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
              : undefined,
      })) {
        const stats = trackStats(chunk, Date.now());
        // The processor merges RUN_FINISHED metadata into the call's messages, here and in the client.
        if (stats && chunk.type === "RUN_FINISHED")
          chunk.metadata = { ...chunk.metadata, aio: { ...chunk.metadata?.aio, stats } };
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
