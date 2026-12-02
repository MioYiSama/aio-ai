import { PROVIDER_KINDS, type ProviderKind } from "@aio-ai/backend/shared";
import type { ProviderView } from "@aio-ai/backend/types";
import { dynamic } from "@solidjs/web";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/solid/alert-dialog";
import { Button } from "@ui-sdk/solid/button";
import { Field, FieldError, FieldLabel } from "@ui-sdk/solid/field";
import { Input } from "@ui-sdk/solid/input";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/solid/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/solid/select";
import { createMemo, createSignal, createUniqueId, For, Loading, Show } from "solid-js";

import { m } from "../paraglide/messages.js";
import { providerKinds } from "../providers";
import {
  useCreateModel,
  useCreateProvider,
  useProviders,
  useRemoteModels,
  useRemoveModel,
  useRemoveProvider,
  useUpdateProvider,
} from "../queries";
import { CheckIcon, PlusIcon, TrashIcon } from "./icons";
import { dialogBackdrop, dialogContent, iconButton, popupContent, pressable } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

const newProvider = "new";

export function ProvidersPanel() {
  const providers = useProviders();

  return (
    <Loading>
      <ProvidersEditor providers={providers.data} />
    </Loading>
  );
}

function ProvidersEditor(props: { providers: ProviderView[] }) {
  // Keeps the choice while it exists; a deleted provider hands over to the first one left.
  const [selected, setSelected] = createSignal<string>((previous?: string) =>
    previous === newProvider || props.providers.some((provider) => provider.id === previous)
      ? previous!
      : (props.providers[0]?.id ?? newProvider),
  );

  return (
    <div class="flex h-full min-h-0 gap-4">
      <div class="flex w-44 shrink-0 flex-col gap-2">
        <ul class="scroll-fade-y min-h-0 flex-1 overflow-y-auto">
          <For each={props.providers}>
            {(provider) => {
              const Icon = dynamic(() => providerKinds[provider.kind].icon);
              return (
                <li>
                  <TitleTooltip
                    title={provider.name}
                    icon={<Icon class="size-4 shrink-0" />}
                    render={(tooltipProps) => <button type="button" {...tooltipProps} />}
                    aria-current={selected() === provider.id ? "true" : undefined}
                    class="text-fg-muted hover:bg-muted hover:text-fg aria-current:bg-muted aria-current:text-fg h-8 w-full min-w-0 justify-start gap-2 rounded-md border-0 bg-transparent px-2 font-normal transition-colors aria-current:font-medium"
                    onClick={() => setSelected(provider.id)}
                  />
                </li>
              );
            }}
          </For>
          <Show when={props.providers.length === 0}>
            <li class="text-fg-muted px-2 py-1.5">{m.no_providers()}</li>
          </Show>
        </ul>
        <Button
          class={`${pressable} justify-start`}
          disabled={selected() === newProvider}
          onClick={() => setSelected(newProvider)}
        >
          <PlusIcon class="size-4 shrink-0" />
          {m.add_provider()}
        </Button>
      </div>

      {/* A scroll timeline can retain its last fade when the new editor is too short to scroll. */}
      <Show when={selected()} keyed>
        {(id) => {
          const selectedProvider = createMemo(() =>
            props.providers.find((provider) => provider.id === id),
          );
          const [revision, setRevision] = createSignal(1);
          return (
            <div class="scroll-fade-y -ms-1 flex min-w-0 flex-1 scrollbar-gutter-stable flex-col gap-6 overflow-y-auto ps-1 pe-2 pb-4">
              <ProviderForm
                provider={selectedProvider()}
                onCreated={setSelected}
                onSaved={() => setRevision((value) => value + 1)}
              />
              <Show when={selectedProvider()}>
                {(provider) => (
                  <Show when={revision()} keyed>
                    {(_revision) => <ModelList provider={provider()} />}
                  </Show>
                )}
              </Show>
            </div>
          );
        }}
      </Show>
    </div>
  );
}

function ProviderForm(props: {
  provider: ProviderView | undefined;
  onCreated: (id: string) => void;
  onSaved: () => void;
}) {
  const createProvider = useCreateProvider();
  const updateProvider = useUpdateProvider();
  const removeProvider = useRemoveProvider();

  // Drafts restart from the saved fields, not on every change to the provider (its models).
  const saved = createMemo(
    () => ({
      id: props.provider?.id,
      name: props.provider?.name ?? "",
      kind: props.provider?.kind ?? ("openai-chat" as ProviderKind),
      baseUrl: props.provider?.baseUrl ?? "",
    }),
    {
      equals: (a, b) =>
        a.id === b.id && a.name === b.name && a.kind === b.kind && a.baseUrl === b.baseUrl,
    },
  );
  const [name, setName] = createSignal(() => saved().name);
  const [kind, setKind] = createSignal<ProviderKind>(() => saved().kind);
  const [baseUrl, setBaseUrl] = createSignal(() => saved().baseUrl);
  const [apiKey, setApiKey] = createSignal(() => (saved().id, ""));

  const failed = () => createProvider.isError || updateProvider.isError;
  const pending = () => createProvider.isPending || updateProvider.isPending;

  function resetErrors() {
    createProvider.reset();
    updateProvider.reset();
  }

  async function save() {
    const fields = { name: name(), kind: kind(), baseUrl: baseUrl() || null };
    const id = props.provider?.id;
    // A failure shows through the mutation's isError.
    if (id === undefined) {
      const created = await createProvider
        .mutate({ ...fields, apiKey: apiKey() })
        .catch(() => null);
      if (created) props.onCreated(created.id);
    } else {
      const key = apiKey();
      const updated = await updateProvider
        .mutate({ id, ...fields, ...(key && { apiKey: key }) })
        .catch(() => null);
      if (updated) {
        setApiKey("");
        props.onSaved();
      }
    }
  }

  // The actions sit outside the form: the delete confirmation renders a form of its own.
  const formId = createUniqueId();

  return (
    <div class="flex flex-col gap-4">
      <form
        id={formId}
        class="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field>
          <FieldLabel>{m.provider_name()}</FieldLabel>
          <Input
            required
            autocomplete="off"
            value={name()}
            onValueChange={(value) => {
              setName(value);
              resetErrors();
            }}
          />
        </Field>
        <Field>
          <FieldLabel>{m.provider_kind()}</FieldLabel>
          <Select
            value={kind()}
            onValueChange={(value: ProviderKind | null) => {
              if (value) setKind(value);
              resetErrors();
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent class={popupContent}>
              <For each={PROVIDER_KINDS}>
                {(option) => {
                  const { icon: Icon, label } = providerKinds[option];
                  return (
                    <SelectItem value={option} label={label}>
                      <Icon class="size-4 shrink-0" />
                      {label}
                      <SelectItemIndicator>
                        <CheckIcon />
                      </SelectItemIndicator>
                    </SelectItem>
                  );
                }}
              </For>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel>{m.base_url()}</FieldLabel>
          <Input
            type="url"
            autocomplete="off"
            placeholder={providerKinds[kind()].baseUrl}
            value={baseUrl()}
            onValueChange={(value) => {
              setBaseUrl(value);
              resetErrors();
            }}
          />
        </Field>
        <Field>
          <FieldLabel>{m.api_key()}</FieldLabel>
          <PasswordInput
            autoComplete="off"
            value={apiKey()}
            onValueChange={(value) => {
              setApiKey(value);
              resetErrors();
            }}
          >
            <PasswordInputControl
              placeholder={props.provider?.hasApiKey ? m.api_key_saved() : undefined}
            />
            <PasswordInputToggle aria-label={m.show_api_key()} />
          </PasswordInput>
        </Field>
        <Show when={failed()}>
          <Field invalid>
            <FieldError match>{m.save_provider_failed()}</FieldError>
          </Field>
        </Show>
      </form>
      <div class="flex justify-end gap-2">
        <Show when={props.provider}>
          {(provider) => (
            <AlertDialog>
              <AlertDialogTrigger data-variant="ghost" class={`${pressable} text-danger me-auto`}>
                {m.delete()}
              </AlertDialogTrigger>
              <AlertDialogBackdrop class={dialogBackdrop} />
              <AlertDialogContent class={dialogContent}>
                <AlertDialogTitle class="text-base font-semibold">
                  {m.delete_provider_title({ name: provider().name })}
                </AlertDialogTitle>
                <AlertDialogDescription class="text-fg-muted">
                  {m.delete_provider_description()}
                </AlertDialogDescription>
                <div class="flex justify-end gap-2">
                  <AlertDialogClose class={pressable}>{m.cancel()}</AlertDialogClose>
                  <AlertDialogClose
                    value="confirm"
                    data-variant="destructive"
                    class={pressable}
                    action={() =>
                      void removeProvider.mutate({ id: provider().id }).catch(console.error)
                    }
                  >
                    {m.delete()}
                  </AlertDialogClose>
                </div>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </Show>
        <Button
          type="submit"
          form={formId}
          data-variant="solid"
          class={pressable}
          disabled={pending()}
        >
          {m.save()}
        </Button>
      </div>
    </div>
  );
}

function ModelList(props: { provider: ProviderView }) {
  const createModel = useCreateModel();
  const removeModel = useRemoveModel();
  const remoteModels = useRemoteModels();
  const [modelName, setModelName] = createSignal("");
  const availableModels = createMemo(() => {
    const existing = new Set(props.provider.models.map((model) => model.name));
    return (remoteModels.data ?? []).filter((name) => !existing.has(name));
  });

  return (
    <section aria-labelledby="provider-models" class="flex flex-col gap-2">
      <h3 id="provider-models" class="font-medium">
        {m.models()}
      </h3>
      <ul class="flex flex-col">
        <For each={props.provider.models}>
          {(model) => (
            <li class="hover:bg-muted flex h-8 items-center gap-2 rounded-md ps-2 pe-0.5 transition-colors">
              <TitleTooltip
                title={model.name}
                render={(tooltipProps) => <span {...tooltipProps} />}
                class="h-auto min-w-0 flex-1 cursor-default justify-start border-0 bg-transparent px-0 font-mono text-[0.8125rem] font-normal"
              />
              <Button
                aria-label={m.remove_model({ model: model.name })}
                class={`${iconButton} hover:text-danger`}
                onClick={() => void removeModel.mutate({ id: model.id }).catch(console.error)}
              >
                <TrashIcon class="size-4 shrink-0" />
              </Button>
            </li>
          )}
        </For>
      </ul>
      <div class="flex flex-col gap-2">
        <Button
          type="button"
          class={`${pressable} self-start`}
          disabled={remoteModels.isPending}
          onClick={() => void remoteModels.mutate(props.provider.id).catch(() => {})}
        >
          {remoteModels.isPending ? m.fetching_models() : m.fetch_models()}
        </Button>
        <Show when={remoteModels.isError}>
          <p role="alert" class="text-danger text-sm">
            {m.fetch_models_failed()}
          </p>
        </Show>
        <Show when={remoteModels.isSuccess && !remoteModels.isPending}>
          <Show
            when={availableModels().length > 0}
            fallback={<p class="text-fg-muted text-sm">{m.fetch_models_none()}</p>}
          >
            <p class="text-fg-muted text-sm">{m.remote_model_placeholder()}</p>
            <ul
              aria-label={m.remote_model_select()}
              class="border-line max-h-40 overflow-y-auto rounded-md border"
            >
              <For each={availableModels()}>
                {(name) => (
                  <li>
                    <Button
                      type="button"
                      class="hover:bg-muted block h-8 w-full min-w-0 truncate rounded-none border-0 bg-transparent px-2 text-start font-mono text-sm shadow-none"
                      title={name}
                      onClick={() => {
                        setModelName(name);
                        createModel.reset();
                      }}
                    >
                      {name}
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </div>
      <form
        class="flex items-start gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          // A failure shows through createModel.isError.
          const model = await createModel
            .mutate({ providerId: props.provider.id, name: modelName() })
            .catch(() => null);
          if (model) setModelName("");
        }}
      >
        <Field invalid={createModel.isError ? true : undefined} class="min-w-0 flex-1">
          <Input
            required
            autocomplete="off"
            aria-label={m.model_id()}
            placeholder={m.model_id()}
            value={modelName()}
            onValueChange={(value) => {
              setModelName(value);
              createModel.reset();
            }}
          />
          <Show when={createModel.isError}>
            <FieldError match>{m.add_model_failed()}</FieldError>
          </Show>
        </Field>
        <Button type="submit" class={pressable} disabled={createModel.isPending}>
          {m.add_model()}
        </Button>
      </form>
    </section>
  );
}
