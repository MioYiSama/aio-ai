import { createSignal } from "solid-js";

// Session storage keeps the open tabs across the reload Paraglide does on a language switch.
const storageKey = "aio-ai:open-tabs";

const [openTabIds, setOpenTabIds] = createSignal<string[]>(
  JSON.parse(sessionStorage.getItem(storageKey) ?? "[]"),
);

function update(change: (ids: string[]) => string[]) {
  setOpenTabIds((ids) => {
    const next = change(ids);
    sessionStorage.setItem(storageKey, JSON.stringify(next));
    return next;
  });
}

export { openTabIds };

// Only the first `slots` tabs show in the strip, so a tab opened past them moves into the last one.
export function openTab(id: string, slots: number) {
  update((ids) => {
    const index = ids.indexOf(id);
    if (index !== -1 && index < slots) return ids;
    const rest = ids.filter((other) => other !== id);
    return rest.toSpliced(Math.min(slots, rest.length + 1) - 1, 0, id);
  });
}

export function closeTab(id: string) {
  update((ids) => ids.filter((other) => other !== id));
}
