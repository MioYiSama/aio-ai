import { RPCHandler } from "@orpc/server/message-port";

import type { Context, Secrets } from "./context";
import { openDatabase } from "./db";
import router from "./routes";

export function createBackend(options: { databasePath: string; secrets: Secrets }) {
  const context: Context = { db: openDatabase(options.databasePath), secrets: options.secrets };
  const handler = new RPCHandler(router);
  return {
    upgrade(port: Parameters<typeof handler.upgrade>[0]) {
      handler.upgrade(port, { context });
    },
  };
}
