import type { UIMessage } from "@tanstack/ai";
import { asc, eq, sql } from "drizzle-orm";
import * as v from "valibot";

import { base } from "#main/api/context.ts";
import { idSchema } from "#main/api/validation.ts";
import type { Database } from "#main/db/index.ts";
import { messages } from "#main/db/schema.ts";

export function listMessages(db: Database, conversationId: string): UIMessage[] {
  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt), sql`rowid`)
    .all()
    .map(({ id, role, parts, metadata, createdAt }) => ({
      id,
      role,
      parts,
      metadata: metadata ?? undefined,
      createdAt,
    }));
}

const listInput = v.object({
  conversationId: idSchema,
});

export default {
  list: base
    .input(listInput)
    .handler(({ input, context }) => listMessages(context.db, input.conversationId)),
};
