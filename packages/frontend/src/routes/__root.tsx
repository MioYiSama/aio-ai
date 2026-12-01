import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { Outlet, createRootRouteWithContext } from "@tanstack/solid-router";

import type { RPC } from "../rpc";

export const Route = createRootRouteWithContext<{ rpc: RPC }>()({
  component: RootComponent,
});

const queryClient = new QueryClient();

function RootComponent() {
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}
