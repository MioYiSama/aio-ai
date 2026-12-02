import { REASONING_EFFORTS, type ReasoningEffort } from "@aio-ai/backend/shared";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/solid/popover";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/solid/slider";
import { createSignal, For } from "solid-js";

import { m } from "../paraglide/messages.js";
import { effortLabel } from "../providers";
import { BrainIcon } from "./icons";
import { popupContent } from "./styles";

const lastStep = REASONING_EFFORTS.length - 1;

export function EffortSlider(props: {
  value: ReasoningEffort;
  onCommit: (effort: ReasoningEffort) => void;
  class?: string;
}) {
  // Follows the thumb while dragging; the saved value takes over again once it changes.
  const [step, setStep] = createSignal(() => REASONING_EFFORTS.indexOf(props.value));
  const effort = () => REASONING_EFFORTS[step()]!;

  return (
    <Popover>
      <PopoverTrigger class={props.class}>
        <BrainIcon class="size-4 shrink-0" />
        <span class="sr-only">{m.reasoning_effort()}: </span>
        {effortLabel(effort())}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        class={`${popupContent} flex w-56 max-w-(--available-width) flex-col gap-2 rounded-xl p-3`}
      >
        <PopoverTitle class="sr-only">{m.reasoning_effort()}</PopoverTitle>
        <p aria-hidden="true" class="text-center text-sm font-medium">
          {effortLabel(effort())}
        </p>
        <Slider
          min={0}
          max={lastStep}
          step={1}
          value={step()}
          format={(value) => effortLabel(REASONING_EFFORTS[value]!)}
          onValueChange={(value) => setStep(value as number)}
          onValueCommit={(value) => props.onCommit(REASONING_EFFORTS[value as number]!)}
          class="min-w-0"
        >
          {/* The rail is the control, padded by the thumb's radius so the thumb stays inside it
              at both ends; the track inside is the span the thumb travels. */}
          <SliderControl class="bg-muted h-6 cursor-pointer rounded-full px-3">
            <SliderTrack class="relative h-full rounded-none bg-transparent">
              <SliderIndicator class="bg-accent rounded-s-none rounded-e-full before:absolute before:inset-y-0 before:-inset-s-3 before:w-3 before:rounded-s-full before:bg-inherit" />
              <For each={REASONING_EFFORTS}>
                {(_, index) => (
                  <span
                    aria-hidden="true"
                    style={{ left: `${(index() / lastStep) * 100}%` }}
                    class={[
                      "pointer-events-none absolute top-1/2 size-1 -translate-1/2 rounded-full",
                      index() <= step() ? "bg-accent-fg/60" : "bg-line-strong",
                    ]}
                  />
                )}
              </For>
              <SliderThumb
                aria-label={m.reasoning_effort()}
                class="bg-paper border-line size-6 border shadow-sm transition-transform data-dragging:scale-105"
              />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </PopoverContent>
    </Popover>
  );
}
