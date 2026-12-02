import { readStringArray, writeStorageJson } from "./storage";

// Session storage keeps the open tabs across the reload Paraglide does on a language switch.
const storageKey = "aio-ai:open-tabs";

export function storedTabIds(storage: Pick<Storage, "getItem"> = sessionStorage): string[] {
  return readStringArray(storage, storageKey);
}

export function storeTabIds(ids: string[], storage: Pick<Storage, "setItem"> = sessionStorage) {
  writeStorageJson(storage, storageKey, ids);
}

// Only the first `slots` tabs show in the strip, so a tab opened past them moves into the last one.
export function withOpenTab(ids: string[], id: string, slots: number) {
  const safeSlots = Math.max(1, slots);
  const index = ids.indexOf(id);
  if (index !== -1 && index < safeSlots) return ids;
  const rest = ids.filter((other) => other !== id);
  return rest.toSpliced(Math.min(safeSlots, rest.length + 1) - 1, 0, id);
}
