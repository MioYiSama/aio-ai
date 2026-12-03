import { setTimeout as sleep } from "node:timers/promises";

import { onError, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/message-port";
import {
  BrowserWindow,
  ipcMain,
  nativeTheme,
  type IpcMainEvent,
  type MessagePortMain,
} from "electron";
import { isRendererURL } from "virtual:vite-plugin-electron";

import type { Context } from "#main/api/context.ts";
import router from "#main/api/routes/index.ts";
import type { Database } from "#main/db/index.ts";
import { IPC_CHANNELS } from "#main/shared.ts";

import { pickDirectory, safeStorageSecrets } from "./native";

/** How long quitting waits for aborted requests to settle. */
const DRAIN_TIMEOUT_MS = 5000;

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

export interface RpcServer {
  /** Stops serving, aborts in-flight requests and waits for them to settle. */
  close(): Promise<void>;
}

/** Serves the router over the MessagePort the renderer's preload hands over on each page load. */
export function serveRpc(db: Database): RpcServer {
  const ports = new Set<MessagePortMain>();
  /** Requests being handled, streams included: they may still write to the database. */
  const pending = new Set<Promise<unknown>>();

  const connect = (event: IpcMainEvent) => {
    const [port] = event.ports;
    if (!port) return;
    const frame = event.senderFrame;
    // The API is the renderer's alone: not for subframes, nor for pages it navigated away to.
    if (!frame || frame.top !== frame || !isRendererURL(frame.url)) {
      console.warn("[rpc] Rejected a port from an untrusted frame:", frame?.url);
      port.close();
      return;
    }

    const window = BrowserWindow.fromWebContents(event.sender);
    const context: Context = {
      db,
      secrets: safeStorageSecrets,
      pickDirectory: () => pickDirectory(window),
      setTheme: (theme) => {
        nativeTheme.themeSource = theme;
      },
    };
    ports.add(port);
    port.on("message", ({ data }) => {
      const request = handler
        .message(port, data, { context })
        .catch((error) => console.error("[rpc] Failed to handle a message:", error))
        .finally(() => pending.delete(request));
      pending.add(request);
    });
    port.once("close", () => {
      ports.delete(port);
      void handler.close(port);
    });
    port.start();
  };
  ipcMain.on(IPC_CHANNELS.START_ORPC_SERVER, connect);

  return {
    async close() {
      ipcMain.off(IPC_CHANNELS.START_ORPC_SERVER, connect);
      const drained = Promise.all([...ports].map((port) => handler.close(port))).then(() =>
        Promise.allSettled(pending),
      );
      await Promise.race([drained, sleep(DRAIN_TIMEOUT_MS)]);
    },
  };
}
