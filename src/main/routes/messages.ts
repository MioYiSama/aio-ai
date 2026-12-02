import type { UIMessage } from "@tanstack/ai";
import { asc, eq, sql } from "drizzle-orm";
import * as v from "valibot";

import { base } from "../context";
import type { Database } from "../db";
import { messages } from "../db/schema";
import { idSchema } from "../validation";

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
