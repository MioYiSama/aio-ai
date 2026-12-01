import { render } from "@solidjs/web";
import { createRouter, RouterProvider } from "@tanstack/solid-router";

import { routeTree } from "./routeTree.gen";
import createRPC from "./rpc";

const rpc = createRPC();
const router = createRouter({ routeTree, context: { rpc } });

declare module "@tanstack/solid-router" {
  interface Register {
    router: typeof router;
  }
}

render(() => <RouterProvider router={router} />, document.body);
