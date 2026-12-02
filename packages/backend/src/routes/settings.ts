import { ORPCError, type } from "@orpc/server";
import { eq } from "drizzle-orm";

import { base } from "../context";
import { models, settings } from "../db/schema";

export default {
  webService: {
    get: base.handler(({ context: { db } }) => {
      const row = db
        .select({ apiKey: settings.deepseekWebApiKey })
        .from(settings)
        .where(eq(settings.id, 1))
        .get();
      return { hasApiKey: row?.apiKey != null };
    }),
    update: base
      .input(type<{ apiKey: string | null }>())
      .handler(async ({ input, context: { db, secrets } }) => {
        const key = typeof input.apiKey === "string" ? input.apiKey.trim() : null;
        if (input.apiKey !== null && (!key || !/^[\x21-\x7e]+$/.test(key)))
          throw new ORPCError("BAD_REQUEST", { message: "Invalid DeepSeek API key" });
        const deepseekWebApiKey = key === null ? null : await secrets.encrypt(key);
        db.insert(settings)
          .values({ id: 1, deepseekWebApiKey })
          .onConflictDoUpdate({ target: settings.id, set: { deepseekWebApiKey } })
          .run();
        return { hasApiKey: deepseekWebApiKey !== null };
      }),
  },
  get: base.handler(({ context: { db } }) => ({
    smallModelId:
      db
        .select({ smallModelId: settings.smallModelId })
        .from(settings)
        .where(eq(settings.id, 1))
        .get()?.smallModelId ?? null,
  })),
  update: base
    .input(type<{ smallModelId: string | null }>())
    .handler(({ input, context: { db } }) => {
      if (
        input.smallModelId !== null &&
        !db.select().from(models).where(eq(models.id, input.smallModelId)).get()
      )
        throw new ORPCError("NOT_FOUND", { message: "Model not found" });
      const row = db
        .insert(settings)
        .values({ id: 1, smallModelId: input.smallModelId })
        .onConflictDoUpdate({ target: settings.id, set: { smallModelId: input.smallModelId } })
        .returning({ smallModelId: settings.smallModelId })
        .get();
      return row;
    }),
};
