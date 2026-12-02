import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { openDatabase } from "./index";
import { conversations, messages, models, projects, providers, settings } from "./schema";

describe("openDatabase", () => {
  it("runs all migrations, sets pragmas, and creates conversation indexes", () => {
    const db = openDatabase(":memory:");
    try {
      const fk = db.$client.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
      expect(fk.foreign_keys).toBe(1);

      const timeout = db.$client.prepare("PRAGMA busy_timeout").get() as { timeout: number };
      expect(timeout.timeout).toBe(5000);

      const indexes = db.$client.prepare("PRAGMA index_list('conversations')").all() as {
        name: string;
      }[];
      const indexNames = indexes.map((row) => row.name);
      expect(indexNames).toContain("conversations_created_at_idx");
      expect(indexNames).toContain("conversations_project_id_idx");
      expect(indexNames).toContain("conversations_model_id_idx");
    } finally {
      db.$client.close();
    }
  });

  it("enforces foreign-key cascades and set-null rules", () => {
    const db = openDatabase(":memory:");
    try {
      const provider = db
        .insert(providers)
        .values({ name: "OpenAI", kind: "openai-chat", baseUrl: null, apiKey: null })
        .returning()
        .get();
      const model = db
        .insert(models)
        .values({ providerId: provider.id, name: "gpt-5" })
        .returning()
        .get();
      const project = db
        .insert(projects)
        .values({ name: "Work", path: "/tmp/work" })
        .returning()
        .get();
      const convo = db
        .insert(conversations)
        .values({ projectId: project.id, modelId: model.id })
        .returning()
        .get();
      db.insert(messages)
        .values({
          id: "m1",
          conversationId: convo.id,
          role: "user",
          parts: [{ type: "text", content: "hi" }],
        })
        .run();
      db.insert(settings).values({ id: 1, smallModelId: model.id }).run();

      // Deleting provider cascades to models and nulls conversation.modelId & settings.smallModelId.
      db.delete(providers).where(eq(providers.id, provider.id)).run();
      expect(db.select().from(models).all()).toHaveLength(0);
      expect(
        db.select().from(conversations).where(eq(conversations.id, convo.id)).get()?.modelId,
      ).toBeNull();
      expect(db.select().from(settings).where(eq(settings.id, 1)).get()?.smallModelId).toBeNull();

      // Deleting project cascades to conversations and their messages.
      db.delete(projects).where(eq(projects.id, project.id)).run();
      expect(db.select().from(conversations).all()).toHaveLength(0);
      expect(db.select().from(messages).all()).toHaveLength(0);
    } finally {
      db.$client.close();
    }
  });

  it("sets 0600 permissions on file-backed SQLite databases on POSIX", () => {
    if (process.platform === "win32") return;
    const dir = mkdtempSync(join(tmpdir(), "aio-ai-db-test-"));
    const dbPath = join(dir, "aio-ai.db");
    const db = openDatabase(dbPath);
    try {
      const mode = statSync(dbPath).mode & 0o777;
      expect(mode).toBe(0o600);
    } finally {
      db.$client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
