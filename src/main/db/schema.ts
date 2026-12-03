import type { UIMessage } from "@tanstack/ai";
import { blob, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import type { ProviderKind, ReasoningEffort } from "#main/shared.ts";

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
export const providers = sqliteTable("providers", {
  id: id(),
  name: text().notNull(),
  kind: text().$type<ProviderKind>().notNull(),
  baseUrl: text("base_url"),
  apiKey: blob("api_key", { mode: "buffer" }),
  createdAt: createdAt(),
});
export const models = sqliteTable(
  "models",
  {
    id: id(),
    providerId: text("provider_id")
      .notNull()
      .references(() => providers.id, { onDelete: "cascade" }),
    name: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("models_provider_id_name_unique").on(t.providerId, t.name)],
);
export const settings = sqliteTable("settings", {
  id: integer().primaryKey(),
  smallModelId: text("small_model_id").references(() => models.id, { onDelete: "set null" }),
  deepseekWebApiKey: blob("deepseek_web_api_key", { mode: "buffer" }),
});
export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    name: text().notNull(),
    path: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("projects_path_unique").on(t.path)],
);
export const conversations = sqliteTable(
  "conversations",
  {
    id: id(),
    title: text(),
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    modelId: text("model_id").references(() => models.id, { onDelete: "set null" }),
    reasoningEffort: text("reasoning_effort").$type<ReasoningEffort>().notNull().default("medium"),
    createdAt: createdAt(),
  },
  (t) => [
    index("conversations_created_at_idx").on(t.createdAt),
    index("conversations_project_id_idx").on(t.projectId),
    index("conversations_model_id_idx").on(t.modelId),
  ],
);
export const messages = sqliteTable(
  "messages",
  {
    id: text().primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text().$type<UIMessage["role"]>().notNull(),
    parts: text({ mode: "json" }).$type<UIMessage["parts"]>().notNull(),
    metadata: text({ mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("messages_conversation_id_created_at_idx").on(t.conversationId, t.createdAt)],
);
