import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { call } from "@orpc/server";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import type { Context, Secrets } from "#main/api/context.ts";
import { openDatabase } from "#main/db/index.ts";
import { messages, providers, settings } from "#main/db/schema.ts";

import chatRouter from "./chat";
import conversationsRouter from "./conversations";
import modelsRouter from "./models";
import projectsRouter from "./projects";
import providersRouter from "./providers";
import settingsRouter from "./settings";

function makeContext(secretsOverride?: Partial<Secrets>): Context {
  const db = openDatabase(":memory:");
  const secrets: Secrets = {
    isAvailable: () => true,
    encrypt: async (plain) => Buffer.from(`enc:${plain}`, "utf8"),
    decrypt: async (cipher) => {
      const text = cipher.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("corrupted");
      return { result: text.slice(4), shouldReEncrypt: false };
    },
    ...secretsOverride,
  };
  return { db, secrets, pickDirectory: async () => null, setTheme: () => {} };
}

describe("oRPC backend routes", () => {
  it("validates inputs with Valibot and redacts provider API keys", async () => {
    const context = makeContext();
    try {
      await expect(
        call(
          providersRouter.create,
          { name: "Bad", kind: "openai-chat", baseUrl: "ftp://example.com", apiKey: "" },
          { context },
        ),
      ).rejects.toThrow();

      await expect(
        call(
          providersRouter.create,
          { name: "BadKey", kind: "openai-chat", baseUrl: null, apiKey: "sk-测试" },
          { context },
        ),
      ).rejects.toThrow();

      const created = await call(
        providersRouter.create,
        {
          name: "OpenAI",
          kind: "openai-chat",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "sk-secret",
        },
        { context },
      );
      expect(created.hasApiKey).toBe(true);
      expect("apiKey" in created).toBe(false);

      const listed = await call(providersRouter.list, undefined, { context });
      expect(listed).toHaveLength(1);
      expect(listed[0]!.hasApiKey).toBe(true);
      expect("apiKey" in listed[0]!).toBe(false);
    } finally {
      context.db.$client.close();
    }
  });

  it("clears saved API key when provider baseUrl origin changes without a new key", async () => {
    const context = makeContext();
    try {
      const created = await call(
        providersRouter.create,
        {
          name: "OpenAI",
          kind: "openai-chat",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "sk-secret",
        },
        { context },
      );

      // Same origin keeps saved key.
      const sameOrigin = await call(
        providersRouter.update,
        {
          id: created.id,
          name: "OpenAI Renamed",
          kind: "openai-chat",
          baseUrl: "https://api.openai.com/v2",
        },
        { context },
      );
      expect(sameOrigin.hasApiKey).toBe(true);

      // Different origin clears saved key when no new key is supplied.
      const changedOrigin = await call(
        providersRouter.update,
        {
          id: created.id,
          name: "Other Host",
          kind: "openai-chat",
          baseUrl: "https://other.example.com/v1",
        },
        { context },
      );
      expect(changedOrigin.hasApiKey).toBe(false);
    } finally {
      context.db.$client.close();
    }
  });

  it("re-encrypts credentials when safeStorage signals shouldReEncrypt", async () => {
    const encrypt = vi.fn(async (plain: string) => Buffer.from(`v2:${plain}`, "utf8"));
    const context = makeContext({
      encrypt,
      decrypt: async () => ({ result: "sk-old", shouldReEncrypt: true }),
    });
    try {
      const provider = context.db
        .insert(providers)
        .values({
          name: "OpenAI",
          kind: "openai-chat",
          baseUrl: "https://api.openai.com/v1",
          apiKey: Buffer.from("v1:sk-old", "utf8"),
        })
        .returning()
        .get();

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ id: "gpt-4o" }] }), { status: 200 }),
      );

      await call(modelsRouter.listRemote, { providerId: provider.id }, { context });
      expect(encrypt).toHaveBeenCalledWith("sk-old");
      const stored = context.db.select().from(providers).where(eq(providers.id, provider.id)).get();
      expect(stored?.apiKey?.toString("utf8")).toBe("v2:sk-old");
    } finally {
      vi.restoreAllMocks();
      context.db.$client.close();
    }
  });

  it("prevents orphaned user messages on missing key and rejects cross-conversation message ID collision", async () => {
    const context = makeContext();
    const dir = mkdtempSync(join(tmpdir(), "aio-proj-"));
    context.pickDirectory = async () => dir;
    try {
      const provider = await call(
        providersRouter.create,
        { name: "Anthropic", kind: "anthropic", baseUrl: null, apiKey: "" },
        { context },
      );
      const model = await call(
        modelsRouter.create,
        { providerId: provider.id, name: "claude-3-5-sonnet" },
        { context },
      );
      const project = (await call(projectsRouter.create, undefined, { context }))!;
      const c1 = await call(conversationsRouter.create, { projectId: project.id }, { context });
      const c2 = await call(conversationsRouter.create, { projectId: project.id }, { context });
      await call(conversationsRouter.update, { id: c1.id, modelId: model.id }, { context });
      await call(conversationsRouter.update, { id: c2.id, modelId: model.id }, { context });

      // Missing API key fails BEFORE inserting user message.
      await expect(async () => {
        const iter = await call(
          chatRouter.send,
          { conversationId: c1.id, message: { id: "msg-1", text: "Hello" } },
          { context },
        );
        for await (const _chunk of iter) {
          // consume
        }
      }).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(context.db.select().from(messages).all()).toHaveLength(0);

      // Seed a message in c1 and verify c2 rejects reusing the same ID.
      context.db
        .insert(messages)
        .values({
          id: "msg-shared",
          conversationId: c1.id,
          role: "user",
          parts: [{ type: "text", content: "hi" }],
        })
        .run();

      await expect(async () => {
        const iter = await call(
          chatRouter.send,
          { conversationId: c2.id, message: { id: "msg-shared", text: "Hello" } },
          { context },
        );
        for await (const _chunk of iter) {
          // consume
        }
      }).rejects.toMatchObject({ code: "CONFLICT" });
    } finally {
      context.db.$client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("renames a conversation and deletes it with its messages", async () => {
    const context = makeContext();
    try {
      const conversation = await call(conversationsRouter.create, { projectId: null }, { context });
      context.db
        .insert(messages)
        .values({
          id: "msg-1",
          conversationId: conversation.id,
          role: "user",
          parts: [{ type: "text", content: "hi" }],
        })
        .run();

      await expect(
        call(conversationsRouter.update, { id: conversation.id, title: "  " }, { context }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      const renamed = await call(
        conversationsRouter.update,
        { id: conversation.id, title: "  Trip plans " },
        { context },
      );
      expect(renamed.title).toBe("Trip plans");
      // Changing the model keeps the title.
      const updated = await call(
        conversationsRouter.update,
        { id: conversation.id, reasoningEffort: renamed.reasoningEffort },
        { context },
      );
      expect(updated.title).toBe("Trip plans");

      await call(conversationsRouter.remove, { id: conversation.id }, { context });
      expect(await call(conversationsRouter.list, undefined, { context })).toHaveLength(0);
      expect(context.db.select().from(messages).all()).toHaveLength(0);
    } finally {
      context.db.$client.close();
    }
  });

  it("adds a picked folder as a project once", async () => {
    const context = makeContext();
    const dir = mkdtempSync(join(tmpdir(), "aio-proj-"));
    try {
      expect(await call(projectsRouter.create, undefined, { context })).toBeNull();

      context.pickDirectory = async () => dir;
      const first = (await call(projectsRouter.create, undefined, { context }))!;
      const second = (await call(projectsRouter.create, undefined, { context }))!;
      expect(second.id).toBe(first.id);
      expect(first.path).toBe(realpathSync(dir));
      expect(first.name).toBe(basename(realpathSync(dir)));
      expect(await call(projectsRouter.list, undefined, { context })).toHaveLength(1);
    } finally {
      context.db.$client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects saving keys when OS credential storage is unavailable", async () => {
    const context = makeContext({ isAvailable: () => false });
    try {
      await expect(
        call(settingsRouter.webService.update, { apiKey: "ds-123" }, { context }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      expect(context.db.select().from(settings).all()).toHaveLength(0);
    } finally {
      context.db.$client.close();
    }
  });
});
