import { createSignal } from "solid-js";

import { isTheme, type Theme } from "#main/shared.ts";
import type { RPC } from "#renderer/lib/rpc/client.ts";

export { isTheme, type Theme };

const storageKey = "aio-ai:theme";

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(storageKey);
    return isTheme(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

const [theme, setThemeSignal] = createSignal<Theme>(readStoredTheme());
/** Set by `initTheme`: the main process recolors native chrome to match. */
let rpc: RPC | undefined;

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  rpc?.app.setTheme.call(next).catch(console.error);
}

export { theme };

export function initTheme(client: RPC) {
  rpc = client;
  apply(theme());
}

let settle: number | undefined;

export function setTheme(next: Theme) {
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    // Ignore storage quota / disabled storage errors.
  }
  setThemeSignal(next);
  const root = document.documentElement;
  root.dataset.themeChanging = "";
  apply(next);
  // Outlasts the 300ms color transition in index.css, which would be cut short otherwise.
  clearTimeout(settle);
  settle = window.setTimeout(() => delete root.dataset.themeChanging, 350);
}
