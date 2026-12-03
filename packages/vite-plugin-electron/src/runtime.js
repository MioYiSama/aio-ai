// Runtime of the `virtual:vite-plugin-electron` module, run in the main process.
import { pathToFileURL } from "node:url";

import { app, net, protocol } from "electron";

import { rendererFile } from "./urls.js";

export { rendererMatcher } from "./urls.js";

/**
 * Serves the built renderer in `dir` at `rendererURL`, a standard and secure custom scheme:
 * root-relative URLs, `fetch` and history routing work as they do on the dev server.
 * Must run before `ready`, like `protocol.registerSchemesAsPrivileged`.
 * @param {string} rendererURL e.g. `app://renderer/`
 * @param {string} dir
 */
export function serveRenderer(rendererURL, dir) {
  const scheme = new URL(rendererURL).protocol.slice(0, -1);
  protocol.registerSchemesAsPrivileged([
    { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
  void app.whenReady().then(() => {
    protocol.handle(scheme, (request) =>
      net.fetch(pathToFileURL(rendererFile(dir, request.url)).href),
    );
  });
}

/**
 * The app icon of unpackaged runs, also shown in the macOS Dock. Packaged apps carry the icon
 * their packager embeds: `undefined`.
 * @param {string} file
 * @returns {string | undefined}
 */
export function devIcon(file) {
  if (app.isPackaged) return undefined;
  void app.whenReady().then(() => app.dock?.setIcon(file));
  return file;
}
