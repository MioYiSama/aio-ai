import type { ModelView } from "@aio-ai/backend/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { useNavigate, useRouteContext } from "@tanstack/solid-router";

import { forgetModelsInCache } from "./cache";

export { forgetModelsInCache };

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

// Read only while the model picker is open. With no cache time, closing it drops the list,
// so each opening asks the provider again.
export function useRemoteModels(providerId: () => string) {
  const rpc = useRPC();
  return useQuery(() => ({
    ...rpc().models.listRemote.queryOptions({ input: { providerId: providerId() } }),
    gcTime: 0,
    retry: false,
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
  return (projectId: string | null) => {
    if (mutation.isPending) return;
    void mutation
      .mutate({ projectId })
      .then((conversation) =>
        navigate({
          to: "/conversations/$conversationId",
          params: { conversationId: conversation.id },
        }),
      )
      .catch((error) => {
        console.error("Couldn't create conversation", error);
      });
  };
}

export function useCreateProject() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  const mutation = useMutation(() =>
    rpc().projects.create.mutationOptions({
      // null means the folder picker was canceled; a folder that is already a project
      // comes back as that project.
      onSuccess: (project) => {
        if (project)
          queryClient.setQueryData(
            rpc().projects.list.queryKey(),
            (list) =>
              list && (list.some((other) => other.id === project.id) ? list : [...list, project]),
          );
      },
    }),
  );
  // Returns void so a ui-sdk Button never holds the cache write.
  return () => {
    if (mutation.isPending) return;
    void mutation.mutate(undefined).catch((error) => {
      console.error("Couldn't add project folder", error);
    });
  };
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

// `leave` runs between the delete and the cache write, so the conversation's tab can close
// before its route would find the conversation gone. Returns void so a ui-sdk Button never
// holds those writes.
export function useRemoveConversation(leave: (id: string) => Promise<unknown>) {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  const mutation = useMutation(() => rpc().conversations.remove.mutationOptions());
  return (id: string) => {
    void mutation
      .mutate({ id })
      .then(async () => {
        await leave(id);
        queryClient.setQueryData(rpc().conversations.list.queryKey(), (list) =>
          list?.filter((other) => other.id !== id),
        );
        queryClient.removeQueries({
          queryKey: rpc().messages.list.queryKey({ input: { conversationId: id } }),
        });
      })
      .catch((error) => {
        console.error("Couldn't delete conversation", error);
      });
  };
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

function useAddModelToCache() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return (model: ModelView) =>
    queryClient.setQueryData(rpc().providers.list.queryKey(), (list) =>
      list?.map((provider) =>
        provider.id === model.providerId
          ? { ...provider, models: [...provider.models, model] }
          : provider,
      ),
    );
}

export function useCreateModel() {
  const rpc = useRPC();
  const addToCache = useAddModelToCache();
  return useMutation(() => rpc().models.create.mutationOptions({ onSuccess: addToCache }));
}

// One request per model; each lands in the cache as it is created, so a failure part way keeps
// the models added before it.
export function useCreateModels() {
  const rpc = useRPC();
  const addToCache = useAddModelToCache();
  return useMutation(() => ({
    mutationFn: async ({ providerId, names }: { providerId: string; names: string[] }) => {
      for (const name of names) addToCache(await rpc().models.create.call({ providerId, name }));
    },
  }));
}

function useForgetModels() {
  const rpc = useRPC();
  const queryClient = useQueryClient();
  return (removed: ReadonlySet<string>) => forgetModelsInCache(queryClient, rpc(), removed);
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
