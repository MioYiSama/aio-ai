import { ORPCError } from "@orpc/server";
import { asc, eq } from "drizzle-orm";
import * as v from "valibot";

import { base } from "#main/api/context.ts";
import { encryptSecret } from "#main/api/secrets.ts";
import {
  baseUrlSchema,
  idSchema,
  nonEmptyText,
  optionalApiKeySchema,
  providerKindSchema,
} from "#main/api/validation.ts";
import type { Database } from "#main/db/index.ts";
import { models, providers } from "#main/db/schema.ts";
import { PROVIDER_DEFAULTS, type ProviderKind } from "#main/shared.ts";
import type { ProviderView } from "#main/types.ts";

const createInput = v.object({
  name: nonEmptyText("Provider name", 256),
  kind: providerKindSchema,
  baseUrl: baseUrlSchema,
  apiKey: optionalApiKeySchema,
});

const updateInput = v.object({
  id: idSchema,
  name: nonEmptyText("Provider name", 256),
  kind: providerKindSchema,
  baseUrl: baseUrlSchema,
  apiKey: v.optional(optionalApiKeySchema),
});

const removeInput = v.object({
  id: idSchema,
});

function effectiveOrigin(kind: ProviderKind, baseUrl: string | null): string | null {
  return URL.parse(baseUrl ?? PROVIDER_DEFAULTS[kind].baseUrl)?.origin ?? null;
}

function view(db: Database, provider: typeof providers.$inferSelect): ProviderView {
  const { apiKey, ...rest } = provider;
  return {
    ...rest,
    hasApiKey: apiKey !== null,
    models: db
      .select()
      .from(models)
      .where(eq(models.providerId, provider.id))
      .orderBy(asc(models.createdAt))
      .all(),
  };
}

export default {
  list: base.handler(({ context: { db } }): ProviderView[] => {
    const allModels = db.select().from(models).orderBy(asc(models.createdAt)).all();
    const modelsByProvider = new Map<string, (typeof allModels)[number][]>();
    for (const model of allModels) {
      const group = modelsByProvider.get(model.providerId);
      if (group) group.push(model);
      else modelsByProvider.set(model.providerId, [model]);
    }
    return db
      .select()
      .from(providers)
      .orderBy(asc(providers.createdAt))
      .all()
      .map(({ apiKey, ...provider }) => ({
        ...provider,
        hasApiKey: apiKey !== null,
        models: modelsByProvider.get(provider.id) ?? [],
      }));
  }),
  create: base.input(createInput).handler(async ({ input, context: { db, secrets } }) => {
    const row = db
      .insert(providers)
      .values({
        name: input.name,
        kind: input.kind,
        baseUrl: input.baseUrl,
        apiKey: input.apiKey ? await encryptSecret(secrets, input.apiKey) : null,
      })
      .returning()
      .get();
    return view(db, row);
  }),
  update: base.input(updateInput).handler(async ({ input, context: { db, secrets } }) => {
    const existing = db.select().from(providers).where(eq(providers.id, input.id)).get();
    if (!existing) throw new ORPCError("NOT_FOUND", { message: "Provider not found" });

    const originChanged =
      effectiveOrigin(existing.kind, existing.baseUrl) !==
      effectiveOrigin(input.kind, input.baseUrl);

    let nextApiKeyPatch: { apiKey: Buffer | null } | Record<string, never> = {};
    if (input.apiKey !== undefined) {
      nextApiKeyPatch = {
        apiKey: input.apiKey ? await encryptSecret(secrets, input.apiKey) : null,
      };
    } else if (originChanged && existing.apiKey !== null) {
      // Never carry an API key across a baseUrl/provider origin change.
      nextApiKeyPatch = { apiKey: null };
    }

    const row = db
      .update(providers)
      .set({
        name: input.name,
        kind: input.kind,
        baseUrl: input.baseUrl,
        ...nextApiKeyPatch,
      })
      .where(eq(providers.id, input.id))
      .returning()
      .get();
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Provider not found" });
    return view(db, row);
  }),
  remove: base.input(removeInput).handler(({ input, context: { db } }) => {
    db.delete(providers).where(eq(providers.id, input.id)).run();
  }),
};
