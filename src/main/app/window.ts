import { BrowserWindow, nativeTheme, shell, type WebContents } from "electron";
import { icon, isRendererURL, preload, rendererURL } from "virtual:vite-plugin-electron";

import { parseHttpUrl } from "#main/lib/http.ts";

/** Matches `--color-canvas` and `--color-fg` in the renderer's `index.css`. */
const TITLEBAR_OVERLAY_COLORS = {
  dark: { color: "#0D0E12", symbolColor: "#F5F2EA" },
  light: { color: "#F5F2EA", symbolColor: "#15171C" },
} as const;

function titleBarOverlay(): Electron.TitleBarOverlayOptions {
  const colors = nativeTheme.shouldUseDarkColors
    ? TITLEBAR_OVERLAY_COLORS.dark
    : TITLEBAR_OVERLAY_COLORS.light;
  return { height: 44, ...colors };
}

export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    icon,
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

  confineToRenderer(window.webContents);
  if (process.platform !== "darwin") {
    const updateTitleBarOverlay = () => window.setTitleBarOverlay(titleBarOverlay());
    nativeTheme.on("updated", updateTitleBarOverlay);
    window.once("closed", () => nativeTheme.off("updated", updateTitleBarOverlay));
  }

  void window.loadURL(rendererURL).catch((error) => {
    console.error("[app] Failed to load the renderer:", error);
  });
  return window;
}

/** Keeps the page on the renderer's URLs; HTTP(S) links open in the OS browser instead. */
function confineToRenderer(contents: WebContents) {
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => {
    if (isRendererURL(url)) return;
    event.preventDefault();
    openExternal(url);
  });
}

function openExternal(url: string) {
  const parsed = parseHttpUrl(url, { allowQueryOrHash: true });
  if (!parsed) return;
  void shell.openExternal(parsed.href).catch((error) => {
    console.error("[app] Failed to open external URL:", error);
  });
}
