import { type CustomHotkeys, defineAppHotkeys } from "@tanstack/solid-hotkeys";

import { m } from "#renderer/paraglide/messages.js";

import { writeStorageJson } from "./storage";

// Ids key the saved custom hotkeys: renaming one drops the user's binding for it.
// Names are read once: switching the language reloads the page.
export const appHotkeys = defineAppHotkeys({
  "conversation.new": { hotkey: "Mod+N", meta: { name: m.shortcut_new_conversation() } },
  "tab.close": { hotkey: "Mod+W", meta: { name: m.shortcut_close_tab() } },
  "tab.next": { hotkey: "Control+Tab", meta: { name: m.shortcut_next_tab() } },
  "tab.previous": { hotkey: "Control+Shift+Tab", meta: { name: m.shortcut_previous_tab() } },
  "sidebar.toggle": {
    hotkey: "Mod+B",
    meta: { name: m.shortcut_toggle_sidebar() },
    options: { requireReset: true },
  },
  "settings.open": { hotkey: "Mod+,", meta: { name: m.shortcut_open_settings() } },
});

declare module "@tanstack/solid-hotkeys" {
  interface Register {
    appHotkeys: typeof appHotkeys;
  }
}

const storageKey = "aio-ai:hotkeys";

// Holds only the hotkeys the user changed, so the rest follow new defaults. The provider drops
// unknown ids and invalid entries.
export function storedCustomHotkeys(): CustomHotkeys {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as CustomHotkeys)
      : {};
  } catch {
    return {};
  }
}

export function storeCustomHotkeys(custom: CustomHotkeys) {
  writeStorageJson(localStorage, storageKey, custom);
}
