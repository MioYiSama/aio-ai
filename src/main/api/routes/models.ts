import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { listRemoteModels } from "#main/ai/remote-models.ts";
import { base } from "#main/api/context.ts";
import { decryptSecret } from "#main/api/secrets.ts";
import { idSchema, nonEmptyText } from "#main/api/validation.ts";
import { models, providers } from "#main/db/schema.ts";

const listRemoteInput = v.object({
  providerId: idSchema,
});

const createInput = v.object({
  providerId: idSchema,
  name: nonEmptyText("Model name", 256),
});

const removeInput = v.object({
  id: idSchema,
});

export default {
  listRemote: base
    .input(listRemoteInput)
    .handler(async ({ input, context: { db, secrets }, signal }) => {
      const provider = db.select().from(providers).where(eq(providers.id, input.providerId)).get();
      if (!provider) throw new ORPCError("NOT_FOUND", { message: "Provider not found" });
      const apiKey = provider.apiKey
        ? await decryptSecret(secrets, provider.apiKey, (nextCipher) => {
            db.update(providers)
              .set({ apiKey: nextCipher })
              .where(eq(providers.id, provider.id))
              .run();
          })
        : "";
      return listRemoteModels(provider, apiKey, signal);
    }),
  create: base.input(createInput).handler(({ input, context: { db } }) => {
    if (!db.select().from(providers).where(eq(providers.id, input.providerId)).get())
      throw new ORPCError("NOT_FOUND", { message: "Provider not found" });
    if (
      db
        .select()
        .from(models)
        .where(and(eq(models.providerId, input.providerId), eq(models.name, input.name)))
        .get()
    )
      throw new ORPCError("CONFLICT", { message: "Model already exists" });
    return db
      .insert(models)
      .values({ providerId: input.providerId, name: input.name })
      .returning()
      .get();
  }),
  remove: base.input(removeInput).handler(({ input, context: { db } }) => {
    db.delete(models).where(eq(models.id, input.id)).run();
  }),
};
