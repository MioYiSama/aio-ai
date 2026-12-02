import { ORPCError, type } from "@orpc/server";
import { and, eq } from "drizzle-orm";

import { base } from "../context";
import { models, providers } from "../db/schema";

export default {
  create: base
    .input(type<{ providerId: string; name: string }>())
    .handler(({ input, context: { db } }) => {
      const name = input.name.trim();
      if (!name) throw new ORPCError("BAD_REQUEST", { message: "Model name is empty" });
      if (!db.select().from(providers).where(eq(providers.id, input.providerId)).get())
        throw new ORPCError("NOT_FOUND", { message: "Provider not found" });
      if (
        db
          .select()
          .from(models)
          .where(and(eq(models.providerId, input.providerId), eq(models.name, name)))
          .get()
      )
        throw new ORPCError("CONFLICT", { message: "Model already exists" });
      return db.insert(models).values({ providerId: input.providerId, name }).returning().get();
    }),
  remove: base.input(type<{ id: string }>()).handler(({ input, context: { db } }) => {
    db.delete(models).where(eq(models.id, input.id)).run();
  }),
};
