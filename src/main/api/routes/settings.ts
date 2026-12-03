import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import * as v from "valibot";

import { base } from "#main/api/context.ts";
import { encryptSecret } from "#main/api/secrets.ts";
import { apiKeySchema, idSchema } from "#main/api/validation.ts";
import { getSettingsRow } from "#main/db/index.ts";
import { models, settings } from "#main/db/schema.ts";

const updateWebServiceInput = v.object({
  apiKey: v.nullable(apiKeySchema),
});

const updateSettingsInput = v.object({
  smallModelId: v.nullable(idSchema),
});

export default {
  webService: {
    get: base.handler(({ context: { db } }) => {
      const row = getSettingsRow(db);
      return { hasApiKey: row?.deepseekWebApiKey != null };
    }),
    update: base
      .input(updateWebServiceInput)
      .handler(async ({ input, context: { db, secrets } }) => {
        const deepseekWebApiKey =
          input.apiKey === null ? null : await encryptSecret(secrets, input.apiKey);
        db.insert(settings)
          .values({ id: 1, deepseekWebApiKey })
          .onConflictDoUpdate({ target: settings.id, set: { deepseekWebApiKey } })
          .run();
        return { hasApiKey: deepseekWebApiKey !== null };
      }),
  },
  get: base.handler(({ context: { db } }) => ({
    smallModelId: getSettingsRow(db)?.smallModelId ?? null,
  })),
  update: base.input(updateSettingsInput).handler(({ input, context: { db } }) => {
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
