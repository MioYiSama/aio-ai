import { ORPCError, type } from "@orpc/server";
import { asc } from "drizzle-orm";

import { base } from "../context";
import { projects } from "../db/schema";

export default {
  list: base.handler(({ context }) =>
    context.db.select().from(projects).orderBy(asc(projects.createdAt)).all(),
  ),
  create: base.input(type<{ name: string }>()).handler(({ input, context }) => {
    const name = input.name.trim();
    if (!name) throw new ORPCError("BAD_REQUEST", { message: "Project name is empty" });
    return context.db.insert(projects).values({ name }).returning().get();
  }),
};
