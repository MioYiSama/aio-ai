import path from "node:path";
import { pathToFileURL } from "node:url";

import { handler } from "@aio-ai/backend";
import { app, BrowserWindow, ipcMain, net, protocol } from "electron";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

void app.whenReady().then(() => {
  // Serve the built renderer from app://renderer/ so root-relative asset URLs
  // and history-based routing work; extensionless paths fall back to the SPA entry.
  const rendererRoot = path.join(import.meta.dirname, "renderer");
  protocol.handle("app", (request) => {
    const file = path.join(rendererRoot, decodeURIComponent(new URL(request.url).pathname));
    const inside = !path.relative(rendererRoot, file).startsWith("..");
    const target = inside && path.extname(file) ? file : path.join(rendererRoot, "index.html");
    return net.fetch(pathToFileURL(target).href);
  });

  ipcMain.on("start-orpc-server", (event) => {
    const [port] = event.ports;
    handler.upgrade(port);
    port.start();
  });

  // Packaged builds carry the icon electron-builder embeds; unpackaged runs would show Electron's.
  const devIcon = app.isPackaged
    ? undefined
    : path.join(import.meta.dirname, "../../../assets/icon.png");
  if (devIcon) app.dock?.setIcon(devIcon);

  const window = new BrowserWindow({
    width: 800,
    height: 600,
    icon: devIcon,
    webPreferences: { preload: path.join(import.meta.dirname, "preload.cjs") },
  });

  void window.loadURL(
    (app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL) ?? "app://renderer/",
  );
});

app.on("window-all-closed", () => {
  app.quit();
});
