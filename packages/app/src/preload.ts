import { contextBridge, ipcRenderer } from "electron";

window.addEventListener("message", (event) => {
  if (event.data === "start-orpc-client") {
    const [port] = event.ports;

    ipcRenderer.postMessage("start-orpc-server", null, [port]);
  }
});

contextBridge.exposeInMainWorld("electron", {
  setTheme: (theme: string) => ipcRenderer.send("set-theme", theme),
});
