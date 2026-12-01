import { useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/")({
  component: RouteComponent,
});

function RouteComponent() {
  const ctx = Route.useRouteContext();

  const q = useQuery(() => ctx().rpc.ping.queryOptions());

  return <div>Hello 1"/"! {q.status}</div>;
}
