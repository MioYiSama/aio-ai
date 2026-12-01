import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { useNavigate, useRouteContext } from "@tanstack/solid-router";

function useRPC() {
  const context = useRouteContext({ from: "__root__" });
  return () => context().rpc;
}

export function useConversations() {
  const rpc = useRPC();
  return useQuery(() => rpc().conversations.list.queryOptions());
}

export function useProjects() {
  const rpc = useRPC();
  return useQuery(() => rpc().projects.list.queryOptions());
}

export function useCreateConversation() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation(() =>
    rpc().conversations.create.mutationOptions({
      // The list is newest first, as the backend returns it.
      onSuccess: (conversation) =>
        queryClient.setQueryData(
          rpc().conversations.list.queryKey(),
          (list) => list && [conversation, ...list],
        ),
    }),
  );
  // Navigating from inside onSuccess, or handing this promise to a ui-sdk Button, never lets
  // the route change render: the pending mutation or button holds the router's writes.
  return (projectId: string | null) =>
    void mutation.mutate({ projectId }).then((conversation) =>
      navigate({
        to: "/conversations/$conversationId",
        params: { conversationId: conversation.id },
      }),
    );
}

export function useCreateProject() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().projects.create.mutationOptions({
      onSuccess: (project) =>
        queryClient.setQueryData(
          rpc().projects.list.queryKey(),
          (list) => list && [...list, project],
        ),
    }),
  );
}
