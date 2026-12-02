import type { ProviderView } from "@aio-ai/backend/types";
import { Button } from "@ui-sdk/solid/button";
import { Field, FieldError } from "@ui-sdk/solid/field";
import { Input } from "@ui-sdk/solid/input";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";

import { useCreateModel, useRemoteModels, useRemoveModel } from "../lib/queries";
import { m } from "../paraglide/messages.js";
import { TrashIcon } from "./icons";
import { iconButton, pressable } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

export function ProviderModelList(props: { provider: ProviderView }) {
  const createModel = useCreateModel();
  const removeModel = useRemoveModel();
  const remoteModels = useRemoteModels();
  const [modelName, setModelName] = createSignal("");

  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  // Reset fetched remote models whenever the provider's connection settings change.
  const connectionKey = createMemo(
    () =>
      `${props.provider.id}:${props.provider.kind}:${props.provider.baseUrl ?? ""}:${props.provider.hasApiKey}`,
  );
  createEffect(connectionKey, () => {
    remoteModels.reset();
  });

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
          if (createModel.isPending) return;
          // A failure shows through createModel.isError.
          const model = await createModel
            .mutate({ providerId: props.provider.id, name: modelName() })
            .catch(() => null);
          if (!disposed && model) setModelName("");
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
