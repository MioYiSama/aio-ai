import { onError, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/message-port";

import type { Context, Secrets } from "./context";
import { openDatabase } from "./db";
import router from "./routes";

export function createBackend(options: {
  databasePath: string;
  secrets: Secrets;
  pickDirectory: Context["pickDirectory"];
}) {
  const db = openDatabase(options.databasePath);
  const context: Context = { db, secrets: options.secrets, pickDirectory: options.pickDirectory };
  const handler = new RPCHandler(router, {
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
  return {
    upgrade(port: Parameters<typeof handler.upgrade>[0]) {
      handler.upgrade(port, { context });
    },
    close() {
      if (db.$client.isOpen) db.$client.close();
    },
  };
}
