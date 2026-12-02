import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  protocol,
  safeStorage,
  shell,
  type WebFrameMain,
} from "electron";
import { preload, rendererURL } from "virtual:vite-plugin-electron";

import type { Context } from "./context";
import { openDatabase } from "./db";
import { appDirs } from "./dirs";
import { parseExternalHttpUrl, resolveAppProtocolPath } from "./protocol";
import { rpcHandler } from "./rpc";
import { IPC_CHANNELS, isTheme, TITLEBAR_OVERLAY_COLORS } from "./shared";

// Must run before `ready`: Chromium reads these paths during startup.
const dirs = appDirs("aio-ai");
app.setPath("userData", dirs.config);
app.setPath("sessionData", dirs.cache);

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | undefined;

app.on("second-instance", () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

if (hasSingleInstanceLock) {
  void app
    .whenReady()
    .then(() => {
      const startUrl = import.meta.env.DEV ? rendererURL : "app://renderer/";
      const rendererOrigin = new URL(startUrl).origin;

      const isTrustedSender = (frame: WebFrameMain | null): boolean => {
        if (!frame || frame.top !== frame) return false;
        return URL.parse(frame.url)?.origin === rendererOrigin;
      };

      const openExternalSafely = (rawUrl: unknown) => {
        const href = parseExternalHttpUrl(rawUrl);
        if (!href) return;
        void shell.openExternal(href).catch((error) => {
          console.error("[app] Failed to open external URL:", error);
        });
      };

      // Serve the built renderer from app://renderer/ so root-relative asset URLs
      // and history-based routing work; extensionless paths fall back to the SPA entry.
      const rendererRoot = path.join(import.meta.dirname, "../renderer");
      protocol.handle("app", (request) => {
        const target = resolveAppProtocolPath(rendererRoot, request.url);
        return net.fetch(pathToFileURL(target).href);
      });

      const db = openDatabase(path.join(dirs.data, "aio-ai.db"));
      app.once("will-quit", () => {
        db.$client.close();
      });

      const context: Context = {
        db,
        secrets: {
          isAvailable: () => {
            if (!safeStorage.isAsyncEncryptionAvailable()) return false;
            if (process.platform === "linux") {
              const storageBackend = safeStorage.getSelectedStorageBackend();
              if (storageBackend === "basic_text" || storageBackend === "unknown") return false;
            }
            return true;
          },
          encrypt: (plain) => safeStorage.encryptStringAsync(plain),
          decrypt: (cipher) => safeStorage.decryptStringAsync(cipher),
        },
        pickDirectory: async () => {
          const options: Electron.OpenDialogOptions = {
            properties: ["openDirectory", "createDirectory"],
          };
          const result =
            mainWindow && !mainWindow.isDestroyed()
              ? await dialog.showOpenDialog(mainWindow, options)
              : await dialog.showOpenDialog(options);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        },
      };

      ipcMain.on(IPC_CHANNELS.START_ORPC_SERVER, (event) => {
        const [port] = event.ports;
        if (!port) return;
        if (!isTrustedSender(event.senderFrame)) {
          console.warn(
            "[app] Rejected oRPC port request from untrusted frame:",
            event.senderFrame?.url,
          );
          port.close();
          return;
        }
        rpcHandler.upgrade(port, { context });
        port.start();
      });

      // The renderer keeps the theme choice; following it here recolors native chrome too.
      ipcMain.on(IPC_CHANNELS.SET_THEME, (event, theme: unknown) => {
        if (!isTrustedSender(event.senderFrame)) return;
        if (isTheme(theme)) {
          nativeTheme.themeSource = theme;
        }
      });

      ipcMain.on(IPC_CHANNELS.OPEN_EXTERNAL, (event, url: unknown) => {
        if (!isTrustedSender(event.senderFrame)) return;
        openExternalSafely(url);
      });

      // Electron's default menu closes the window on Mod+W. The renderer owns that key (it closes
      // the active tab) and the other app shortcuts users can rebind, so the menu leaves them out.
      const isMac = process.platform === "darwin";
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          ...(isMac ? [{ role: "appMenu" as const }] : []),
          { role: "editMenu" },
          { role: "viewMenu" },
          {
            role: "windowMenu",
            submenu: [
              { role: "minimize" },
              { role: "zoom" },
              ...(isMac ? [{ type: "separator" as const }, { role: "front" as const }] : []),
            ],
          },
        ]),
      );

      // Packaged builds carry the icon electron-builder embeds; unpackaged runs would show Electron's.
      const devIcon = app.isPackaged
        ? undefined
        : path.join(import.meta.dirname, "../../assets/icon.png");
      if (devIcon) app.dock?.setIcon(devIcon);

      const titleBarOverlay = (): Electron.TitleBarOverlayOptions => ({
        height: 44,
        ...(nativeTheme.shouldUseDarkColors
          ? TITLEBAR_OVERLAY_COLORS.dark
          : TITLEBAR_OVERLAY_COLORS.light),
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
        webPreferences: {
          preload,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      mainWindow = window;
      window.once("closed", () => {
        if (mainWindow === window) mainWindow = undefined;
      });

      // Keep the renderer locked to its own origin; external HTTP(S) links open in the OS browser.
      window.webContents.setWindowOpenHandler(({ url }) => {
        openExternalSafely(url);
        return { action: "deny" };
      });
      window.webContents.on("will-navigate", (event, url) => {
        if (URL.parse(url)?.origin === rendererOrigin) return;
        event.preventDefault();
        openExternalSafely(url);
      });

      if (process.platform !== "darwin") {
        const updateTitleBarOverlay = () => {
          if (!window.isDestroyed()) window.setTitleBarOverlay(titleBarOverlay());
        };
        nativeTheme.on("updated", updateTitleBarOverlay);
        window.once("closed", () => nativeTheme.off("updated", updateTitleBarOverlay));
      }

      void window.loadURL(startUrl).catch((error) => {
        console.error("[app] Failed to load renderer URL:", error);
      });
    })
    .catch((error) => {
      console.error("[app] Startup failed:", error);
      app.quit();
    });
}

app.on("window-all-closed", () => {
  app.quit();
});
