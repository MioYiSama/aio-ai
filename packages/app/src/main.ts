import path from "node:path";

import { handler } from "@aio-ai/backend";
import { app, BrowserWindow, ipcMain } from "electron";

function resolve(name: string) {
  return path.resolve(import.meta.dirname, name);
}

void app.whenReady().then(() => {
  ipcMain.on("start-orpc-server", async (event) => {
    const [port] = event.ports;
    handler.upgrade(port);
    port.start();
  });

  const win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: { preload: resolve("../preload.cjs") },
  });

  if (import.meta.env.DEV) {
    void win.loadURL("http://localhost:5173/");
  } else {
    void win.loadFile(resolve("renderer/index.html"));
  }

  win.webContents.openDevTools({ mode: "detach" });
});

app.on("window-all-closed", () => {
  app.quit();
});
