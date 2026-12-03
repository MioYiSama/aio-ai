import { render } from "@solidjs/web";
import { HotkeysProvider } from "@tanstack/solid-hotkeys";
import { createRouter, RouterProvider } from "@tanstack/solid-router";

import { appHotkeys, storeCustomHotkeys, storedCustomHotkeys } from "./lib/prefs/hotkeys";
import { initTheme } from "./lib/prefs/theme";
import createRPC from "./lib/rpc/client";
import { getLocale } from "./paraglide/runtime.js";
import { routeTree } from "./routeTree.gen";

document.documentElement.lang = getLocale();
const rpc = createRPC();
initTheme(rpc);

const router = createRouter({ routeTree, context: { rpc } });

declare module "@tanstack/solid-router" {
  interface Register {
    router: typeof router;
  }
}

// Read once: afterwards the provider holds them, and saves each change.
const customHotkeys = storedCustomHotkeys();

render(
  () => (
    <HotkeysProvider
      appHotkeys={appHotkeys}
      customHotkeys={customHotkeys}
      onCustomHotkeysChange={storeCustomHotkeys}
    >
      <RouterProvider router={router} />
    </HotkeysProvider>
  ),
  document.body,
);
