import { onError, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/message-port";

import router from "./routes";

/** Serves the router over a renderer's MessagePort: `rpcHandler.upgrade(port, { context })`. */
export const rpcHandler = new RPCHandler(router, {
  interceptors: [
    onError((error) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (error instanceof Error && error.name === "AbortError") return;
      if (error instanceof ORPCError) {
        console.warn(`[orpc] ${error.code}: ${error.message}`);
        return;
      }
      console.error("[orpc] Unhandled procedure error:", error);
    }),
  ],
});
