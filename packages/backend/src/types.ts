import type { RouterClient as ServerRouterClient } from "@orpc/server";

import type { conversations, models, projects, providers } from "./db/schema";
import type router from "./routes";

export type RouterClient = ServerRouterClient<typeof router>;
export type Conversation = typeof conversations.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type ModelView = typeof models.$inferSelect;
export type ProviderView = Omit<typeof providers.$inferSelect, "apiKey"> & {
  hasApiKey: boolean;
  models: ModelView[];
};
export type AppSettings = { smallModelId: string | null };
