import { RPCHandler } from "@orpc/server/message-port";

import router from "./routes";

export const handler = new RPCHandler(router);
