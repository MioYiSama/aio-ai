import { RPCHandler } from "@orpc/server/message-port";

import router from "./routes";

type SupportedMessagePort = Parameters<RPCHandler<{}>["upgrade"]>[0];

const handler = new RPCHandler(router);

export function start(port: SupportedMessagePort) {
  handler.upgrade(port);
}
