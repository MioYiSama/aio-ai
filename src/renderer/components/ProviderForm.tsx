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
import { createMemo, createSignal, createUniqueId, For, onCleanup, Show } from "solid-js";

import { PROVIDER_KINDS, type ProviderKind } from "#main/shared.ts";
import type { ProviderView } from "#main/types.ts";
import { providerKinds } from "#renderer/lib/providers.ts";
import {
  useCreateProvider,
  useRemoveProvider,
  useUpdateProvider,
} from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

import { CheckIcon } from "./icons";
import { dialogBackdrop, dialogContent, popupContent, pressable } from "./styles";

export function ProviderForm(props: {
  provider: ProviderView | undefined;
  onCreated: (id: string) => void;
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

  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  const failed = () => createProvider.isError || updateProvider.isError;
  const pending = () => createProvider.isPending || updateProvider.isPending;

  function resetErrors() {
    createProvider.reset();
    updateProvider.reset();
  }

  async function save() {
    if (pending()) return;
    const fields = { name: name(), kind: kind(), baseUrl: baseUrl() || null };
    const id = props.provider?.id;
    // A failure shows through the mutation's isError.
    if (id === undefined) {
      const created = await createProvider
        .mutate({ ...fields, apiKey: apiKey() })
        .catch(() => null);
      if (!disposed && created) props.onCreated(created.id);
    } else {
      const key = apiKey();
      const updated = await updateProvider
        .mutate({ id, ...fields, ...(key && { apiKey: key }) })
        .catch(() => null);
      if (!disposed && updated) {
        setApiKey("");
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
