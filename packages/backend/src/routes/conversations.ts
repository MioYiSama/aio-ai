import { ORPCError, os, type } from "@orpc/server";

import { conversations, projects, type Conversation } from "../db";

export default {
  list: os.handler((): Conversation[] => [...conversations.values()].reverse()),

  create: os.input(type<{ projectId: string | null }>()).handler(({ input: { projectId } }) => {
    if (projectId !== null && !projects.has(projectId)) {
      throw new ORPCError("NOT_FOUND", { message: "Project not found" });
    }

    const conversation: Conversation = {
      id: crypto.randomUUID(),
      title: null,
      projectId,
      createdAt: new Date(),
    };
    conversations.set(conversation.id, conversation);
    return conversation;
  }),
};
