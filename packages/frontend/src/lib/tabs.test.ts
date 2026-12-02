import { describe, expect, it } from "vite-plus/test";

import { storedTabIds, storeTabIds, withOpenTab } from "./tabs";

function memoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe("tabs", () => {
  it("reads and writes tab IDs safely even with corrupted storage", () => {
    const empty = memoryStorage();
    expect(storedTabIds(empty)).toEqual([]);

    storeTabIds(["a", "b"], empty);
    expect(storedTabIds(empty)).toEqual(["a", "b"]);

    const corrupted = memoryStorage({ "aio-ai:open-tabs": "{bad json" });
    expect(storedTabIds(corrupted)).toEqual([]);

    const nonArray = memoryStorage({ "aio-ai:open-tabs": '{"x":1}' });
    expect(storedTabIds(nonArray)).toEqual([]);

    const mixed = memoryStorage({ "aio-ai:open-tabs": '["a", 123, null, "b"]' });
    expect(storedTabIds(mixed)).toEqual(["a", "b"]);
  });

  it("places opened tabs within visible slots without reordering visible ones", () => {
    // Already visible -> unchanged reference.
    const existing = ["a", "b", "c"];
    expect(withOpenTab(existing, "b", 3)).toBe(existing);

    // Past visible slots -> moves into last visible slot.
    expect(withOpenTab(["a", "b", "c", "d"], "d", 2)).toEqual(["a", "d", "b", "c"]);

    // New tab -> inserted at last visible slot when full, or appended when space remains.
    expect(withOpenTab(["a", "b"], "c", 4)).toEqual(["a", "b", "c"]);
    expect(withOpenTab(["a", "b", "c"], "d", 2)).toEqual(["a", "d", "b", "c"]);

    // Non-positive slot count still places at index 0 safely.
    expect(withOpenTab(["a", "b"], "c", 0)).toEqual(["c", "a", "b"]);
  });
});
