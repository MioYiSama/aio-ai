import { Button } from "@ui-sdk/solid/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog";
import { Field, FieldError } from "@ui-sdk/solid/field";
import { Input } from "@ui-sdk/solid/input";
import { Listbox, ListboxItem, ListboxItemIndicator } from "@ui-sdk/solid/listbox";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";

import type { ProviderView } from "#main/types.ts";
import {
  useCreateModel,
  useCreateModels,
  useRemoteModels,
  useRemoveModel,
} from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

import { CloudDownloadIcon, LoaderCircleIcon, TrashIcon } from "./icons";
import { QueryBoundary } from "./QueryBoundary";
import { dialogBackdrop, dialogContent, iconButton, pressable } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

export function ProviderModelList(props: { provider: ProviderView }) {
  const createModel = useCreateModel();
  const removeModel = useRemoveModel();
  const [modelName, setModelName] = createSignal("");

  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  return (
    <section aria-labelledby="provider-models" class="flex flex-col gap-2">
      <div class="flex h-8 items-center justify-between gap-2 pe-0.5">
        <h3 id="provider-models" class="font-medium">
          {m.models()}
        </h3>
        <RemoteModelsDialog provider={props.provider} />
      </div>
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

function RemoteModelsDialog(props: { provider: ProviderView }) {
  const createModels = useCreateModels();
  const [open, setOpen] = createSignal(false);
  const [selected, setSelected] = createSignal<string[]>([]);

  const existing = createMemo(() => new Set(props.provider.models.map((model) => model.name)));
  // Models added before a failed batch leave the list but stay in the selection.
  const toAdd = createMemo(() => selected().filter((name) => !existing().has(name)));

  const centered = "text-fg-muted flex flex-1 items-center justify-center gap-2 text-center";

  return (
    <Dialog
      open={open()}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setSelected([]);
        createModels.reset();
      }}
    >
      <DialogTrigger aria-label={m.fetch_models()} class={iconButton}>
        <CloudDownloadIcon class="size-4 shrink-0" />
      </DialogTrigger>
      <DialogBackdrop class={dialogBackdrop} />
      <DialogContent
        class={`${dialogContent} h-[min(32rem,calc(100dvh-2rem))] w-[min(30rem,calc(100%-2rem))] overflow-hidden`}
      >
        <DialogTitle class="text-base font-semibold">{m.fetch_models()}</DialogTitle>
        <div class="flex min-h-0 flex-1 flex-col gap-3">
          <QueryBoundary
            fallback={
              <p role="status" class={centered}>
                <LoaderCircleIcon class="size-4 shrink-0 animate-spin" />
                {m.fetching_models()}
              </p>
            }
            errorFallback={(_, retry) => (
              <div class="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                <p role="alert" class="text-danger text-balance">
                  {m.fetch_models_failed()}
                </p>
                <Button class={pressable} onClick={retry}>
                  {m.retry()}
                </Button>
              </div>
            )}
          >
            <RemoteModelPicker
              providerId={props.provider.id}
              existing={existing()}
              emptyClass={centered}
              onSelect={setSelected}
            />
          </QueryBoundary>
        </div>
        <Show when={createModels.isError}>
          <p role="alert" class="text-danger">
            {m.add_models_failed()}
          </p>
        </Show>
        <div class="flex justify-end gap-2">
          <DialogClose class={pressable}>{m.cancel()}</DialogClose>
          <Button
            data-variant="solid"
            class={pressable}
            disabled={toAdd().length === 0 || createModels.isPending}
            onClick={() =>
              void createModels.mutate({ providerId: props.provider.id, names: toAdd() }).then(
                () => setOpen(false),
                // Shows through createModels.isError.
                () => {},
              )
            }
          >
            {toAdd().length > 0 ? m.add_models({ count: toAdd().length }) : m.add_model()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Mounts with the dialog's content, so each opening fetches the provider's current list.
function RemoteModelPicker(props: {
  providerId: string;
  existing: ReadonlySet<string>;
  emptyClass: string;
  onSelect: (names: string[]) => void;
}) {
  const remoteModels = useRemoteModels(() => props.providerId);
  const [search, setSearch] = createSignal("");
  let list: HTMLDivElement | undefined;

  const available = createMemo(() => remoteModels.data.filter((name) => !props.existing.has(name)));
  const shown = createMemo(() => {
    const needle = search().trim().toLowerCase();
    return needle ? available().filter((name) => name.toLowerCase().includes(needle)) : available();
  });

  return (
    <Show
      when={available().length > 0}
      fallback={<p class={props.emptyClass}>{m.fetch_models_none()}</p>}
    >
      <Input
        autocomplete="off"
        aria-label={m.search_models()}
        placeholder={m.search_models()}
        value={search()}
        onValueChange={(value) => {
          setSearch(value);
          list!.scrollTop = 0;
        }}
      />
      {/* Stays mounted while the search matches nothing, so the selection survives. */}
      <Listbox
        ref={(element) => (list = element)}
        multiple
        aria-label={m.remote_model_select()}
        defaultValue={[] as string[]}
        onValueChange={(value) => props.onSelect(value)}
        class={["min-h-0 w-full flex-1 overflow-y-auto", shown().length === 0 && "hidden"]}
      >
        <For each={shown()}>
          {(name) => (
            <ListboxItem value={name} class="shrink-0 font-mono text-[0.8125rem]">
              {/* IDs often share a long prefix, so they wrap instead of truncating. */}
              <span class="min-w-0 flex-1 py-1 wrap-anywhere">{name}</span>
              <ListboxItemIndicator />
            </ListboxItem>
          )}
        </For>
      </Listbox>
      <Show when={shown().length === 0}>
        <p class={props.emptyClass}>{m.no_matching_models()}</p>
      </Show>
    </Show>
  );
}
