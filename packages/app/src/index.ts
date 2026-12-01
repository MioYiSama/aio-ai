import { start } from "@aio-ai/backend";
import { app, BrowserWindow, ipcMain } from "electron";

void app.whenReady().then(() => {
  ipcMain.on("start-orpc-server", async (event) => {
    const [port] = event.ports;
    start(port);
    port.start();
  });

  const win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: { preload: "preload.js" },
  });

  if (import.meta.env.DEV) {
    void win.loadURL("http://localhost:5173/");
  } else {
    void win.loadFile("dist/index.html");
  }
});

app.on("window-all-closed", () => {
  app.quit();
});
