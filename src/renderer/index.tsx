import { render } from "@solidjs/web";
import { HotkeysProvider } from "@tanstack/solid-hotkeys";
import { createRouter, RouterProvider } from "@tanstack/solid-router";

import { appHotkeys, storeCustomHotkeys, storedCustomHotkeys } from "./lib/hotkeys";
import createRPC from "./lib/rpc";
import { initTheme } from "./lib/theme";
import { getLocale } from "./paraglide/runtime.js";
import { routeTree } from "./routeTree.gen";

document.documentElement.lang = getLocale();
initTheme();

const rpc = createRPC();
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
