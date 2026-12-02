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
import { createMemo, For, Loading, Show } from "solid-js";

import { m } from "../paraglide/messages.js";
import { providerKinds } from "../providers";
import { useProviders } from "../queries";
import { AnthropicIcon, DeepSeekIcon, GeminiIcon, OpenAIIcon, QwenIcon } from "./icons";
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
  // Provide labels without mounting a hidden list, which can miss popup positioning in ui-sdk.
  const itemToLabel = createMemo(() => {
    const groups = providers.data;
    const noneLabel = props.noneLabel;
    return (id: string) => {
      if (id === noneValue) return noneLabel ?? "";
      for (const group of groups) {
        const model = group.models.find((model) => model.id === id);
        if (model) return model.name;
      }
      return "";
    };
  });

  return (
    <Loading>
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
          <SelectValue class="truncate" />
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
                    {(model) => {
                      const ModelIcon = dynamic(
                        () => modelBrandIcon(model.name) ?? providerKinds[provider.kind].icon,
                      );
                      return (
                        <SelectItem value={model.id} label={model.name} class={rowClass}>
                          <span class="border-line bg-surface grid size-5 shrink-0 place-items-center rounded-full border">
                            <ModelIcon class="size-3.5" />
                          </span>
                          <span class="truncate" title={model.name}>
                            {model.name}
                          </span>
                        </SelectItem>
                      );
                    }}
                  </For>
                </SelectGroup>
              );
            }}
          </For>
          <SelectEmpty class="text-fg-muted px-2 py-1.5">{m.no_models()}</SelectEmpty>
        </SelectContent>
      </Select>
    </Loading>
  );
}
