import { createSignal } from "solid-js";

export type Theme = "system" | "light" | "dark";

declare global {
  interface Window {
    // Exposed by the Electron preload; absent when the frontend runs in a plain browser.
    electron?: { setTheme(theme: Theme): void };
  }
}

const storageKey = "aio-ai:theme";

function isTheme(value: unknown): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

const stored = localStorage.getItem(storageKey);
const [theme, setThemeSignal] = createSignal<Theme>(isTheme(stored) ? stored : "system");

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  window.electron?.setTheme(next);
}

export { theme, isTheme };

export function initTheme() {
  apply(theme());
}

let settle: number | undefined;

export function setTheme(next: Theme) {
  localStorage.setItem(storageKey, next);
  setThemeSignal(next);
  const root = document.documentElement;
  root.dataset.themeChanging = "";
  apply(next);
  // Outlasts the 300ms color transition in index.css, which would be cut short otherwise.
  clearTimeout(settle);
  settle = window.setTimeout(() => delete root.dataset.themeChanging, 350);
}
