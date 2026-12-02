import { ORPCError, type } from "@orpc/server";
import { eq } from "drizzle-orm";

import { base } from "../context";
import { models, settings } from "../db/schema";

export default {
  get: base.handler(({ context: { db } }) => ({
    smallModelId: db.select().from(settings).where(eq(settings.id, 1)).get()?.smallModelId ?? null,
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
        .returning()
        .get();
      return { smallModelId: row.smallModelId };
    }),
};
