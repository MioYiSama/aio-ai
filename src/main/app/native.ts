import { dialog, safeStorage, type BrowserWindow } from "electron";

import type { Secrets } from "#main/api/context.ts";

/** API keys encrypted with the OS credential store. */
export const safeStorageSecrets: Secrets = {
  isAvailable: () => {
    if (!safeStorage.isAsyncEncryptionAvailable()) return false;
    if (process.platform !== "linux") return true;
    // Linux falls back to plain text when no keyring is running.
    const backend = safeStorage.getSelectedStorageBackend();
    return backend !== "basic_text" && backend !== "unknown";
  },
  encrypt: (plain) => safeStorage.encryptStringAsync(plain),
  decrypt: (cipher) => safeStorage.decryptStringAsync(cipher),
};

/** Asks for a directory, attached to `parent` while it is open. */
export async function pickDirectory(parent: BrowserWindow | null): Promise<string | null> {
  const options: Electron.OpenDialogOptions = { properties: ["openDirectory", "createDirectory"] };
  const result =
    parent && !parent.isDestroyed()
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
}
