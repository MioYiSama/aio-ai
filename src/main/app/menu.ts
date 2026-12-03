import { Menu } from "electron";

/**
 * Electron's default menu closes the window on Mod+W. The renderer owns that key (it closes
 * the active tab) and the other app shortcuts users can rebind, so the menu leaves them out.
 */
export function setApplicationMenu() {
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
}
