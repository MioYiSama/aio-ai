import { ORPCError, os, type } from "@orpc/server";

import { projects, type Project } from "../db";

export default {
  list: os.handler((): Project[] => [...projects.values()]),

  create: os.input(type<{ name: string }>()).handler(({ input }) => {
    const name = input.name.trim();
    if (!name) throw new ORPCError("BAD_REQUEST", { message: "Project name is empty" });

    const project: Project = { id: crypto.randomUUID(), name, createdAt: new Date() };
    projects.set(project.id, project);
    return project;
  }),
};
