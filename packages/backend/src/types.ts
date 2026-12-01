import type { RouterClient as ServerRouterClient } from "@orpc/server";

import router from "./routes";

export type RouterClient = ServerRouterClient<typeof router>;
