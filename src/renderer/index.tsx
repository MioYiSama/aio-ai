import { render } from "@solidjs/web";
import { createRouter, RouterProvider } from "@tanstack/solid-router";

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

render(() => <RouterProvider router={router} />, document.body);
