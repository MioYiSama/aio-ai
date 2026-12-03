import { dynamic } from "@solidjs/web";
import { Button } from "@ui-sdk/solid/button";
import { createMemo, createSignal, For, Show } from "solid-js";

import type { ProviderView } from "#main/types.ts";
import { providerKinds } from "#renderer/lib/providers.ts";
import { useProviders } from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

import { PlusIcon } from "./icons";
import { ProviderForm } from "./ProviderForm";
import { ProviderModelList } from "./ProviderModelList";
import { QueryBoundary } from "./QueryBoundary";
import { pressable } from "./styles";
import { TitleTooltip } from "./TitleTooltip";

const newProvider = "new";

export function ProvidersPanel() {
  const providers = useProviders();

  return (
    <QueryBoundary>
      <ProvidersEditor providers={providers.data} />
    </QueryBoundary>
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
          return (
            <div class="scroll-fade-y -ms-1 flex min-w-0 flex-1 scrollbar-gutter-stable flex-col gap-6 overflow-y-auto ps-1 pe-2 pb-4">
              <ProviderForm provider={selectedProvider()} onCreated={setSelected} />
              <Show when={selectedProvider()}>
                {(provider) => <ProviderModelList provider={provider()} />}
              </Show>
            </div>
          );
        }}
      </Show>
    </div>
  );
}
