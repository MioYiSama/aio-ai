import { asc } from "drizzle-orm";
import * as v from "valibot";

import { base } from "../context";
import { projects } from "../db/schema";
import { nonEmptyText } from "../validation";

const createInput = v.object({
  name: nonEmptyText("Project name", 256),
});

export default {
  list: base.handler(({ context }) =>
    context.db.select().from(projects).orderBy(asc(projects.createdAt)).all(),
  ),
  create: base
    .input(createInput)
    .handler(({ input, context }) =>
      context.db.insert(projects).values({ name: input.name }).returning().get(),
    ),
};
