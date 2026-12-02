import {
  Select,
  SelectContent,
  SelectEmpty,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/solid/select";
import { For, Loading, Show } from "solid-js";

import { m } from "../paraglide/messages.js";
import { useProviders } from "../queries";
import { CheckIcon } from "./icons";
import { popupContent } from "./styles";

const noneValue = "none";

export function ModelSelect(props: {
  value: string | null;
  onValueChange: (id: string | null) => void;
  placeholder: string;
  noneLabel?: string;
  label?: string;
  class?: string;
}) {
  const providers = useProviders();

  return (
    <Loading>
      <Select
        placeholder={props.placeholder}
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
          class={`${popupContent} max-h-(--available-height) max-w-[min(22rem,var(--available-width))] min-w-48`}
        >
          <Show when={props.noneLabel}>
            {(label) => (
              <SelectItem value={noneValue} label={label()}>
                {label()}
                <SelectItemIndicator>
                  <CheckIcon />
                </SelectItemIndicator>
              </SelectItem>
            )}
          </Show>
          <For each={providers.data.filter((provider) => provider.models.length > 0)}>
            {(provider) => (
              <SelectGroup>
                <SelectGroupLabel class="text-fg-muted truncate px-2 pt-1.5 pb-1 text-xs font-medium">
                  {provider.name}
                </SelectGroupLabel>
                <For each={provider.models}>
                  {(model) => (
                    <SelectItem value={model.id} label={model.name}>
                      <span class="truncate">{model.name}</span>
                      <SelectItemIndicator>
                        <CheckIcon />
                      </SelectItemIndicator>
                    </SelectItem>
                  )}
                </For>
              </SelectGroup>
            )}
          </For>
          <SelectEmpty>{m.no_models()}</SelectEmpty>
        </SelectContent>
      </Select>
    </Loading>
  );
}
