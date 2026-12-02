import { IPC_CHANNELS } from "@aio-ai/backend/shared";
import { contextBridge, ipcRenderer } from "electron";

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

contextBridge.exposeInMainWorld("electron", {
  setTheme: (theme: string) => ipcRenderer.send(IPC_CHANNELS.SET_THEME, theme),
  openExternal: (url: string) => ipcRenderer.send(IPC_CHANNELS.OPEN_EXTERNAL, url),
});
