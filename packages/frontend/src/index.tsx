import { render } from "@solidjs/web";
import { createRouter, RouterProvider } from "@tanstack/solid-router";

import { getLocale } from "./paraglide/runtime.js";
import { routeTree } from "./routeTree.gen";
import createRPC from "./rpc";
import { initTheme } from "./theme";

document.documentElement.lang = getLocale();
initTheme();

const rpc = createRPC();
const router = createRouter({ routeTree, context: { rpc } });

declare module "@tanstack/solid-router" {
  interface Register {
    router: typeof router;
  }
}

render(() => <RouterProvider router={router} />, document.body);
