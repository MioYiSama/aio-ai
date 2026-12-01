import type { RouterClient } from "@aio-ai/backend/types";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/message-port";
import { createTanstackQueryUtils, type RouterUtils } from "@orpc/tanstack-query";

export type RPC = RouterUtils<RouterClient>;

export default function createRPC(): RPC {
  const { port1: clientPort, port2: serverPort } = new MessageChannel();
  window.postMessage("start-orpc-client", "*", [serverPort]);
  clientPort.start();

  const link = new RPCLink({ port: clientPort });
  const rpc: RouterClient = createORPCClient(link);
  return createTanstackQueryUtils(rpc);
}
