import { ipcRenderer } from "electron";

import { IPC_CHANNELS } from "#main/shared.ts";

// The preload exposes nothing: it hands the renderer's MessagePort to the main process, and
// everything else goes through oRPC over it.
window.addEventListener("message", (event) => {
  if (
    event.source !== window ||
    event.origin !== window.location.origin ||
    event.data !== IPC_CHANNELS.START_ORPC_CLIENT
  ) {
    return;
  }
  const [port] = event.ports;
  if (!port) return;
  ipcRenderer.postMessage(IPC_CHANNELS.START_ORPC_SERVER, null, [port]);
});
