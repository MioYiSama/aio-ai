import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { HeadContent, Outlet, createRootRouteWithContext } from "@tanstack/solid-router";

import logo from "../../../../assets/logo.svg";
import type { RPC } from "../rpc";

export const Route = createRootRouteWithContext<{ rpc: RPC }>()({
  head: () => ({ links: [{ rel: "icon", type: "image/svg+xml", href: logo }] }),
  component: RootComponent,
});

const queryClient = new QueryClient();

function RootComponent() {
  return (
    <QueryClientProvider client={queryClient}>
      <HeadContent />
      <Outlet />
    </QueryClientProvider>
  );
}
