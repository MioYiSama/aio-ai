import { realpath } from "node:fs/promises";
import { basename } from "node:path";

import { asc, eq } from "drizzle-orm";

import { base } from "#main/api/context.ts";
import { projects } from "#main/db/schema.ts";

export default {
  list: base.handler(({ context }) =>
    context.db.select().from(projects).orderBy(asc(projects.createdAt)).all(),
  ),
  create: base.handler(async ({ context }) => {
    const { db } = context;
    const picked = await context.pickDirectory();
    if (picked === null) return null;
    const path = await realpath(picked);
    const existing = db.select().from(projects).where(eq(projects.path, path)).get();
    if (existing) return existing;
    return db
      .insert(projects)
      .values({ name: basename(path) || path, path })
      .returning()
      .get();
  }),
};
