import { ORPCError, type } from "@orpc/server";
import { chat, type UIMessage } from "@tanstack/ai";
import { desc, eq, isNotNull } from "drizzle-orm";

import { createChatOptions, loadTarget } from "../ai";
import { base } from "../context";
import { conversations, models, projects, settings } from "../db/schema";
import { DEFAULT_REASONING_EFFORT, REASONING_EFFORTS, type ReasoningEffort } from "../shared";
import { listMessages } from "./messages";

export default {
  list: base.handler(({ context: { db } }) =>
    db.select().from(conversations).orderBy(desc(conversations.createdAt)).all(),
  ),
  create: base.input(type<{ projectId: string | null }>()).handler(({ input, context: { db } }) => {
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
  update: base
    .input(type<{ id: string; modelId?: string | null; reasoningEffort?: ReasoningEffort }>())
    .handler(({ input, context: { db } }) => {
      const current = db.select().from(conversations).where(eq(conversations.id, input.id)).get();
      if (!current) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      if (
        input.modelId != null &&
        !db.select().from(models).where(eq(models.id, input.modelId)).get()
      )
        throw new ORPCError("NOT_FOUND", { message: "Model not found" });
      if (input.reasoningEffort !== undefined && !REASONING_EFFORTS.includes(input.reasoningEffort))
        throw new ORPCError("BAD_REQUEST", { message: "Invalid reasoning effort" });
      const updated = db
        .update(conversations)
        .set({
          modelId: input.modelId === undefined ? current.modelId : input.modelId,
          reasoningEffort: input.reasoningEffort ?? current.reasoningEffort,
        })
        .where(eq(conversations.id, input.id))
        .returning()
        .get();
      if (!updated) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      return updated;
    }),
  generateTitle: base
    .input(type<{ id: string }>())
    .handler(async ({ input, context: { db, secrets } }) => {
      const conversation = db
        .select()
        .from(conversations)
        .where(eq(conversations.id, input.id))
        .get();
      if (!conversation) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      const smallModelId = db.select().from(settings).where(eq(settings.id, 1)).get()?.smallModelId;
      if (conversation.title !== null || !smallModelId) return conversation;
      const history = listMessages(db, input.id);
      const textOf = (message: UIMessage | undefined) =>
        message?.parts
          .filter((part) => part.type === "text")
          .map((part) => part.content)
          .join("\n") ?? "";
      const assistant = history.find(
        (message) => message.role === "assistant" && textOf(message).trim(),
      );
      if (!assistant) return conversation;
      const firstUserText = textOf(history.find((message) => message.role === "user"));
      const prompt: UIMessage = {
        id: crypto.randomUUID(),
        role: "user",
        parts: [
          {
            type: "text",
            content: `User:\n${firstUserText.slice(0, 2000)}\n\nAssistant:\n${textOf(assistant).slice(0, 2000)}`,
          },
        ],
      };
      const options = await createChatOptions(loadTarget(db, smallModelId), secrets, null, [
        prompt,
      ]);
      const { text } = await chat({
        ...options,
        systemPrompts: [
          "Write a short title for this conversation, in the language the user wrote in. At most 8 words, or 16 characters for Chinese or Japanese. No quotes and no trailing punctuation. Reply with the title only.",
        ],
        threadId: crypto.randomUUID(),
        stream: false,
      });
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
        .where(eq(conversations.id, input.id))
        .returning()
        .get();
      if (!updated) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" });
      return updated;
    }),
};
