import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { useNavigate, useRouteContext } from "@tanstack/solid-router";

export function useRPC() {
  const context = useRouteContext({ from: "__root__" });
  return () => context().rpc;
}

export function useConversations() {
  const rpc = useRPC();
  return useQuery(() => rpc().conversations.list.queryOptions());
}

export function useMessages(conversationId: () => string) {
  const rpc = useRPC();
  return useQuery(() =>
    rpc().messages.list.queryOptions({ input: { conversationId: conversationId() } }),
  );
}

export function useProviders() {
  const rpc = useRPC();
  return useQuery(() => rpc().providers.list.queryOptions());
}

export function useSettings() {
  const rpc = useRPC();
  return useQuery(() => rpc().settings.get.queryOptions());
}

export function useWebService() {
  const rpc = useRPC();
  return useQuery(() => rpc().settings.webService.get.queryOptions());
}

export function useUpdateWebService() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().settings.webService.update.mutationOptions({
      onSuccess: (status) =>
        queryClient.setQueryData(rpc().settings.webService.get.queryKey(), status),
    }),
  );
}

export function useRemoteModels() {
  const rpc = useRPC();
  return useMutation(() => ({
    mutationFn: (providerId: string) => rpc().models.listRemote.call({ providerId }),
  }));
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

export function useUpdateConversation() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().conversations.update.mutationOptions({
      onSuccess: (conversation) =>
        queryClient.setQueryData(rpc().conversations.list.queryKey(), (list) =>
          list?.map((other) => (other.id === conversation.id ? conversation : other)),
        ),
    }),
  );
}

export function useCreateProvider() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().providers.create.mutationOptions({
      onSuccess: (provider) =>
        queryClient.setQueryData(
          rpc().providers.list.queryKey(),
          (list) => list && [...list, provider],
        ),
    }),
  );
}

export function useUpdateProvider() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().providers.update.mutationOptions({
      onSuccess: (provider) =>
        queryClient.setQueryData(rpc().providers.list.queryKey(), (list) =>
          list?.map((other) => (other.id === provider.id ? provider : other)),
        ),
    }),
  );
}

export function useCreateModel() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().models.create.mutationOptions({
      onSuccess: (model) =>
        queryClient.setQueryData(rpc().providers.list.queryKey(), (list) =>
          list?.map((provider) =>
            provider.id === model.providerId
              ? { ...provider, models: [...provider.models, model] }
              : provider,
          ),
        ),
    }),
  );
}

// Deleting models nulls the references to them in the backend (conversations, the title model),
// so the caches drop them as well.
function useForgetModels() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return (removed: ReadonlySet<string>) => {
    queryClient.setQueryData(rpc().conversations.list.queryKey(), (list) =>
      list?.map((conversation) =>
        conversation.modelId !== null && removed.has(conversation.modelId)
          ? { ...conversation, modelId: null }
          : conversation,
      ),
    );
    queryClient.setQueryData(rpc().settings.get.queryKey(), (settings) =>
      settings?.smallModelId != null && removed.has(settings.smallModelId)
        ? { ...settings, smallModelId: null }
        : settings,
    );
  };
}

export function useRemoveProvider() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  const forgetModels = useForgetModels();
  return useMutation(() =>
    rpc().providers.remove.mutationOptions({
      onSuccess: (_, { id }) => {
        const key = rpc().providers.list.queryKey();
        const provider = queryClient.getQueryData(key)?.find((other) => other.id === id);
        queryClient.setQueryData(key, (list) => list?.filter((other) => other.id !== id));
        forgetModels(new Set(provider?.models.map((model) => model.id)));
      },
    }),
  );
}

export function useRemoveModel() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  const forgetModels = useForgetModels();
  return useMutation(() =>
    rpc().models.remove.mutationOptions({
      onSuccess: (_, { id }) => {
        queryClient.setQueryData(rpc().providers.list.queryKey(), (list) =>
          list?.map((provider) =>
            provider.models.some((model) => model.id === id)
              ? { ...provider, models: provider.models.filter((model) => model.id !== id) }
              : provider,
          ),
        );
        forgetModels(new Set([id]));
      },
    }),
  );
}

export function useUpdateSettings() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return useMutation(() =>
    rpc().settings.update.mutationOptions({
      onSuccess: (settings) => queryClient.setQueryData(rpc().settings.get.queryKey(), settings),
    }),
  );
}
