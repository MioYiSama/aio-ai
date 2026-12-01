// Session storage keeps the open tabs across the reload Paraglide does on a language switch.
const storageKey = "aio-ai:open-tabs";

export function storedTabIds(): string[] {
  return JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
}

export function storeTabIds(ids: string[]) {
  sessionStorage.setItem(storageKey, JSON.stringify(ids));
}

// Only the first `slots` tabs show in the strip, so a tab opened past them moves into the last one.
export function withOpenTab(ids: string[], id: string, slots: number) {
  const index = ids.indexOf(id);
  if (index !== -1 && index < slots) return ids;
  const rest = ids.filter((other) => other !== id);
  return rest.toSpliced(Math.min(slots, rest.length + 1) - 1, 0, id);
}
