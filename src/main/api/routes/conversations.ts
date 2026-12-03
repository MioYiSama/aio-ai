import { ORPCError } from "@orpc/server";
import { chat, type UIMessage } from "@tanstack/ai";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import * as v from "valibot";

import { createChatOptions, loadTarget } from "#main/ai/chat-options.ts";
import { base } from "#main/api/context.ts";
import { idSchema, nonEmptyText, reasoningEffortSchema } from "#main/api/validation.ts";
import { getSettingsRow } from "#main/db/index.ts";
import { conversations, messages, models, projects } from "#main/db/schema.ts";
import { DEFAULT_REASONING_EFFORT, extractMessageText } from "#main/shared.ts";

const TITLE_TIMEOUT_MS = 30_000;

const createInput = v.object({
  projectId: v.nullable(idSchema),
});

const updateInput = v.object({
  id: idSchema,
  title: v.optional(nonEmptyText("Title", 200)),
  modelId: v.optional(v.nullable(idSchema)),
  reasoningEffort: v.optional(reasoningEffortSchema),
});

const removeInput = v.object({
  id: idSchema,
});

const generateTitleInput = v.object({
  id: idSchema,
});

export default {
  list: base.handler(({ context: { db } }) =>
    db.select().from(conversations).orderBy(desc(conversations.createdAt)).all(),
  ),
  create: base.input(createInput).handler(({ input, context: { db } }) => {
    if (
      input.projectId !== null &&
      !db.select().from(projects).where(eq(projects.id, input.projectId)).get()
    )
      throw new ORPCError("NOT_FOUND", { message: "Project not found" });
    const previous = db
      .select()
      .from(conversations)
      .where(isNotNull(conversations.modelId))
      .orderBy(desc(conversations.createdAt))
      .get();
    return db
      .insert(conversations)
      .values({
        projectId: input.projectId,
        modelId: previous?.modelId ?? null,
        reasoningEffort: previous?.reasoningEffort ?? DEFAULT_REASONING_EFFORT,
      })
      .returning()
      .get();
  }),
  update: base.input(updateInput).handler(({ input, context: { db } }) => {
    const current = db.select().from(conversations).where(eq(conversations.id, input.id)).get();
    if (!current) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
    if (
      input.modelId != null &&
      !db.select().from(models).where(eq(models.id, input.modelId)).get()
    )
      throw new ORPCError("NOT_FOUND", { message: "Model not found" });
    const updated = db
      .update(conversations)
      .set({
        title: input.title ?? current.title,
        modelId: input.modelId === undefined ? current.modelId : input.modelId,
        reasoningEffort: input.reasoningEffort ?? current.reasoningEffort,
      })
      .where(eq(conversations.id, input.id))
      .returning()
      .get();
    if (!updated) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
    return updated;
  }),
  // Its messages go with it through the foreign key's cascade.
  remove: base.input(removeInput).handler(({ input, context: { db } }) => {
    db.delete(conversations).where(eq(conversations.id, input.id)).run();
  }),
  generateTitle: base
    .input(generateTitleInput)
    .handler(async ({ input, context: { db, secrets }, signal }) => {
      const conversation = db
        .select()
        .from(conversations)
        .where(eq(conversations.id, input.id))
        .get();
      if (!conversation) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      const smallModelId = getSettingsRow(db)?.smallModelId;
      if (conversation.title !== null || !smallModelId) return conversation;

      const firstUser = db
        .select({ parts: messages.parts })
        .from(messages)
        .where(and(eq(messages.conversationId, input.id), eq(messages.role, "user")))
        .orderBy(asc(messages.createdAt), sql`rowid`)
        .limit(1)
        .get();
      const firstAssistantCandidates = db
        .select({ parts: messages.parts })
        .from(messages)
        .where(and(eq(messages.conversationId, input.id), eq(messages.role, "assistant")))
        .orderBy(asc(messages.createdAt), sql`rowid`)
        .limit(10)
        .all();
      const assistantText = firstAssistantCandidates
        .map((row) => extractMessageText(row))
        .find((text) => text.trim().length > 0);
      if (!assistantText) return conversation;

      const firstUserText = extractMessageText(firstUser);
      const prompt: UIMessage = {
        id: crypto.randomUUID(),
        role: "user",
        parts: [
          {
            type: "text",
            content: `User:\n${firstUserText.slice(0, 2000)}\n\nAssistant:\n${assistantText.slice(0, 2000)}`,
          },
        ],
      };

      const abortController = new AbortController();
      const timeout = AbortSignal.timeout(TITLE_TIMEOUT_MS);
      const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
      const onAbort = () => abortController.abort(combined.reason);
      if (combined.aborted) onAbort();
      else combined.addEventListener("abort", onAbort, { once: true });

      let text: string;
      try {
        const options = await createChatOptions(
          loadTarget(db, smallModelId),
          secrets,
          null,
          [prompt],
          db,
        );
        const result = await chat({
          ...options,
          abortController,
          systemPrompts: [
            "Write a short title for this conversation, in the language the user wrote in. At most 8 words, or 16 characters for Chinese or Japanese. No quotes and no trailing punctuation. Reply with the title only.",
          ],
          threadId: crypto.randomUUID(),
          stream: false,
        });
        text = result.text;
      } finally {
        combined.removeEventListener("abort", onAbort);
      }

      const title = text
        .split("\n")
        .map((line) => line.trim())
        .find(Boolean)
        ?.replace(/^[#*\s]+/, "")
        .replace(/^["'“”「」]+|["'“”「」]+$/g, "")
        .trim()
        .slice(0, 80);
      if (!title) return conversation;

      const updated = db
        .update(conversations)
        .set({ title })
        .where(and(eq(conversations.id, input.id), isNull(conversations.title)))
        .returning()
        .get();
      if (updated) return updated;

      const latest = db.select().from(conversations).where(eq(conversations.id, input.id)).get();
      if (!latest) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      return latest;
    }),
};
