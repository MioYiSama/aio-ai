import { isTheme, type Theme } from "@aio-ai/backend/shared";
import { createSignal } from "solid-js";

export { isTheme, type Theme };

declare global {
  interface Window {
    // Exposed by the Electron preload; absent when the frontend runs in a plain browser.
    electron?: {
      setTheme(theme: Theme): void;
      openExternal(url: string): void;
    };
  }
}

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

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  window.electron?.setTheme(next);
}

export { theme };

export function initTheme() {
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
