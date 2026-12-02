import path from "node:path";
import { pathToFileURL } from "node:url";

import { createBackend } from "@aio-ai/backend";
import { app, BrowserWindow, ipcMain, nativeTheme, net, protocol, safeStorage } from "electron";

import { appDirs } from "./dirs";

// Must run before `ready`: Chromium reads these paths during startup.
const dirs = appDirs("aio-ai");
app.setPath("userData", dirs.config);
app.setPath("sessionData", dirs.cache);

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

  const backend = createBackend({
    databasePath: path.join(dirs.data, "aio-ai.db"),
    secrets: {
      encrypt: (plain) => safeStorage.encryptStringAsync(plain),
      decrypt: async (cipher) => (await safeStorage.decryptStringAsync(cipher)).result,
    },
  });

  ipcMain.on("start-orpc-server", (event) => {
    const [port] = event.ports;
    backend.upgrade(port);
    port.start();
  });

  // The renderer keeps the theme choice; following it here recolors native chrome too.
  ipcMain.on("set-theme", (_event, theme: unknown) => {
    if (theme === "system" || theme === "light" || theme === "dark") {
      nativeTheme.themeSource = theme;
    }
  });

  // Packaged builds carry the icon electron-builder embeds; unpackaged runs would show Electron's.
  const devIcon = app.isPackaged
    ? undefined
    : path.join(import.meta.dirname, "../../../assets/icon.png");
  if (devIcon) app.dock?.setIcon(devIcon);

  // Matches --color-canvas and --color-fg in the frontend's index.css.
  const titleBarOverlay = (): Electron.TitleBarOverlayOptions => ({
    height: 44,
    ...(nativeTheme.shouldUseDarkColors
      ? { color: "#0D0E12", symbolColor: "#F5F2EA" }
      : { color: "#F5F2EA", symbolColor: "#15171C" }),
  });

  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    icon: devIcon,
    // On macOS the overlay only exposes the traffic lights' area to CSS; its colors apply elsewhere.
    titleBarStyle: "hidden",
    titleBarOverlay: titleBarOverlay(),
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: { preload: path.join(import.meta.dirname, "preload.cjs") },
  });

  if (process.platform !== "darwin") {
    const updateTitleBarOverlay = () => window.setTitleBarOverlay(titleBarOverlay());
    nativeTheme.on("updated", updateTitleBarOverlay);
    window.once("closed", () => nativeTheme.off("updated", updateTitleBarOverlay));
  }

  void window.loadURL(
    (app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL) ?? "app://renderer/",
  );
});

app.on("window-all-closed", () => {
  app.quit();
});
