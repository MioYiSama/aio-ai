import path from "node:path";

import { app } from "electron";

import { appDirs } from "./app/dirs";
import { setApplicationMenu } from "./app/menu";
import { serveRpc } from "./app/rpc";
import { createMainWindow } from "./app/window";
import { openDatabase } from "./db";

// Must run before `ready`: Chromium reads these paths during startup.
const dirs = appDirs("aio-ai");
app.setPath("userData", dirs.config);
app.setPath("sessionData", dirs.cache);

if (app.requestSingleInstanceLock()) {
  void app
    .whenReady()
    .then(start)
    .catch((error) => {
      console.error("[app] Startup failed:", error);
      app.quit();
    });
} else {
  // The running instance takes over, see `second-instance`.
  app.quit();
}

// The app quits once its window closes, Electron's default without a `window-all-closed` listener.
function start() {
  const db = openDatabase(path.join(dirs.data, "aio-ai.db"));
  const rpc = serveRpc(db);
  // Aborted replies still save what they streamed: the database closes once they settle.
  app.once("will-quit", (event) => {
    event.preventDefault();
    void rpc.close().finally(() => {
      db.$client.close();
      // Electron ignores `quit()` until it is done dispatching this event.
      setImmediate(() => app.quit());
    });
  });

  setApplicationMenu();
  const window = createMainWindow();
  app.on("second-instance", () => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
}
