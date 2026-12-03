import type { RouterClient as ServerRouterClient } from "@orpc/server";

import type router from "./api/routes";
import type { conversations, models, projects, providers } from "./db/schema";

export type RouterClient = ServerRouterClient<typeof router>;
export type Conversation = typeof conversations.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type ModelView = typeof models.$inferSelect;
export type ProviderView = Omit<typeof providers.$inferSelect, "apiKey"> & {
  hasApiKey: boolean;
  models: ModelView[];
};
