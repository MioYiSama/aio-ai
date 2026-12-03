import { dynamic } from "@solidjs/web";
import {
  Select,
  SelectContent,
  SelectEmpty,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  type SelectContentProps,
} from "@ui-sdk/solid/select";
import { createMemo, For, Show } from "solid-js";

import type { ProviderKind } from "#main/shared.ts";
import { providerKinds } from "#renderer/lib/providers.ts";
import { useProviders } from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

import { AnthropicIcon, DeepSeekIcon, GeminiIcon, OpenAIIcon, QwenIcon } from "./icons";
import { QueryBoundary } from "./QueryBoundary";
import { popupContent } from "./styles";

const noneValue = "none";
const rowClass =
  "h-9 gap-2.5 rounded-md px-2 text-sm data-selected:bg-muted/60 data-highlighted:bg-muted";

function modelBrandIcon(name: string) {
  if (/\b(?:gemini|gemma)\b/i.test(name)) return GeminiIcon;
  if (/\b(?:anthropic|claude)\b/i.test(name)) return AnthropicIcon;
  if (/\bdeepseek\b/i.test(name)) return DeepSeekIcon;
  if (/\bqwen\b/i.test(name)) return QwenIcon;
  if (/\b(?:openai|gpt)\b/i.test(name)) return OpenAIIcon;
}

function ModelBadge(props: { name: string; kind: ProviderKind }) {
  const Icon = dynamic(() => modelBrandIcon(props.name) ?? providerKinds[props.kind].icon);
  return (
    <span
      aria-hidden="true"
      class="border-line bg-surface grid size-5 shrink-0 place-items-center rounded-full border"
    >
      <Icon class="size-3.5" />
    </span>
  );
}

export function ModelSelect(props: {
  value: string | null;
  onValueChange: (id: string | null) => void;
  placeholder: string;
  noneLabel?: string;
  label?: string;
  side?: SelectContentProps["side"];
  class?: string;
}) {
  const providers = useProviders();
  const findModel = createMemo(() => {
    const groups = providers.data;
    return (id: string) => {
      for (const group of groups) {
        const model = group.models.find((model) => model.id === id);
        if (model) return { model, kind: group.kind };
      }
    };
  });

  // Provide labels without mounting a hidden list, which can miss popup positioning in ui-sdk.
  const itemToLabel = createMemo(() => {
    const lookup = findModel();
    const noneLabel = props.noneLabel;
    return (id: string) => (id === noneValue ? (noneLabel ?? "") : (lookup(id)?.model.name ?? ""));
  });

  return (
    <QueryBoundary inline>
      <Select
        placeholder={props.placeholder}
        itemToLabel={itemToLabel()}
        value={props.value ?? (props.noneLabel === undefined ? null : noneValue)}
        onValueChange={(value: string | null) =>
          props.onValueChange(value === noneValue ? null : value)
        }
      >
        <Show when={props.label}>
          {(label) => <SelectLabel class="sr-only">{label()}</SelectLabel>}
        </Show>
        <SelectTrigger class={props.class}>
          <span class="flex min-w-0 items-center gap-1.5">
            <Show when={props.value === null ? undefined : findModel()(props.value)}>
              {(selected) => <ModelBadge name={selected().model.name} kind={selected().kind} />}
            </Show>
            <SelectValue class="truncate" />
          </span>
        </SelectTrigger>
        <SelectContent
          side={props.side}
          align="start"
          class={`${popupContent} max-h-(--available-height) max-w-[min(22rem,var(--available-width))] min-w-[min(16rem,var(--available-width))]`}
        >
          <Show when={props.noneLabel}>
            {(label) => (
              <SelectItem value={noneValue} label={label()} class={rowClass}>
                <span class="truncate">{label()}</span>
              </SelectItem>
            )}
          </Show>
          <For each={providers.data.filter((provider) => provider.models.length > 0)}>
            {(provider) => {
              const ProviderIcon = dynamic(() => providerKinds[provider.kind].icon);
              return (
                <SelectGroup class="not-first:mt-1">
                  <SelectGroupLabel class="text-fg-muted flex h-9 min-w-0 items-center gap-2 px-2 text-sm">
                    <ProviderIcon class="size-4 shrink-0" />
                    <span class="truncate" title={provider.name}>
                      {provider.name}
                    </span>
                  </SelectGroupLabel>
                  <For each={provider.models}>
                    {(model) => (
                      <SelectItem value={model.id} label={model.name} class={rowClass}>
                        <ModelBadge name={model.name} kind={provider.kind} />
                        <span class="truncate" title={model.name}>
                          {model.name}
                        </span>
                      </SelectItem>
                    )}
                  </For>
                </SelectGroup>
              );
            }}
          </For>
          <SelectEmpty class="text-fg-muted px-2 py-1.5">{m.no_models()}</SelectEmpty>
        </SelectContent>
      </Select>
    </QueryBoundary>
  );
}
