import { ORPCError, type } from "@orpc/server";
import { asc, eq } from "drizzle-orm";

import { base } from "../context";
import type { Database } from "../db";
import { models, providers } from "../db/schema";
import { PROVIDER_KINDS, type ProviderKind } from "../shared";
import type { ProviderView } from "../types";

type ProviderInput = { name: string; kind: ProviderKind; baseUrl: string | null };
function validate(input: ProviderInput) {
  const name = input.name.trim();
  if (!name) throw new ORPCError("BAD_REQUEST", { message: "Provider name is empty" });
  if (!(PROVIDER_KINDS as readonly string[]).includes(input.kind))
    throw new ORPCError("BAD_REQUEST", { message: "Invalid provider kind" });
  const baseUrl = input.baseUrl?.trim() || null;
  if (baseUrl) {
    try {
      new URL(baseUrl);
    } catch {
      throw new ORPCError("BAD_REQUEST", { message: "Invalid base URL" });
    }
  }
  return { name, kind: input.kind, baseUrl };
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
    return db
      .select()
      .from(providers)
      .orderBy(asc(providers.createdAt))
      .all()
      .map(({ apiKey, ...provider }) => ({
        ...provider,
        hasApiKey: apiKey !== null,
        models: allModels.filter((model) => model.providerId === provider.id),
      }));
  }),
  create: base
    .input(type<ProviderInput & { apiKey: string }>())
    .handler(({ input, context: { db, secrets } }) => {
      const row = db
        .insert(providers)
        .values({
          ...validate(input),
          apiKey: input.apiKey ? Buffer.from(secrets.encrypt(input.apiKey)) : null,
        })
        .returning()
        .get();
      return view(db, row);
    }),
  update: base
    .input(type<ProviderInput & { id: string; apiKey?: string }>())
    .handler(({ input, context: { db, secrets } }) => {
      if (!db.select().from(providers).where(eq(providers.id, input.id)).get())
        throw new ORPCError("NOT_FOUND", { message: "Provider not found" });
      const row = db
        .update(providers)
        .set({
          ...validate(input),
          ...(input.apiKey === undefined
            ? {}
            : { apiKey: input.apiKey ? Buffer.from(secrets.encrypt(input.apiKey)) : null }),
        })
        .where(eq(providers.id, input.id))
        .returning()
        .get();
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Provider not found" });
      return view(db, row);
    }),
  remove: base.input(type<{ id: string }>()).handler(({ input, context: { db } }) => {
    db.delete(providers).where(eq(providers.id, input.id)).run();
  }),
};
