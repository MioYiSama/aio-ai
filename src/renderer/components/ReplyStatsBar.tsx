import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/solid/tooltip";
import { createEffect, createSignal, For, omit } from "solid-js";

import type { ReplyStats } from "#main/shared.ts";
import { m } from "#renderer/paraglide/messages.js";
import { getLocale } from "#renderer/paraglide/runtime.js";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  DatabaseZapIcon,
  GaugeIcon,
  LayersIcon,
  TimerIcon,
} from "./icons";
import { tooltipContent } from "./styles";

// Tucked under the composer so only its upper half shows.
export function ReplyStatsBar(props: {
  stats: ReplyStats | undefined;
  startedAt: Date | undefined;
  running: boolean;
}) {
  const locale = getLocale();
  const tokens = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const speed = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const unit = (name: "minute" | "second", fractionDigits = 0) =>
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit: name,
      unitDisplay: "narrow",
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
  const minutes = unit("minute");
  const seconds = unit("second");
  const fractionalSeconds = unit("second", 1);

  const [now, setNow] = createSignal(Date.now());
  createEffect(
    () => props.running,
    (running) => {
      if (!running) return;
      setNow(Date.now());
      const timer = setInterval(() => setNow(Date.now()), 100);
      return () => clearInterval(timer);
    },
  );

  const elapsed = () => {
    const ms =
      props.running && props.startedAt
        ? Math.max(0, now() - props.startedAt.getTime())
        : props.stats?.durationMs;
    if (ms === undefined) return "–";
    if (ms < 60_000) return fractionalSeconds.format(ms / 1000);
    const total = Math.floor(ms / 1000);
    return `${minutes.format(Math.floor(total / 60))} ${seconds.format(total % 60)}`;
  };

  const count = (key: keyof NonNullable<ReplyStats["usage"]>) => () => {
    const value = props.stats?.usage?.[key];
    return value === undefined ? "–" : tokens.format(value);
  };
  const items = [
    { Icon: ArrowUpIcon, label: m.stats_input(), value: count("inputTokens") },
    { Icon: ArrowDownIcon, label: m.stats_output(), value: count("outputTokens") },
    { Icon: DatabaseZapIcon, label: m.stats_cache_read(), value: count("cacheReadTokens") },
    {
      Icon: GaugeIcon,
      label: m.stats_speed(),
      value: () => {
        const usage = props.stats?.usage;
        const generationMs = props.stats?.generationMs ?? 0;
        return usage && generationMs > 0
          ? `${speed.format((usage.outputTokens / generationMs) * 1000)} tok/s`
          : "–";
      },
    },
    { Icon: TimerIcon, label: m.stats_elapsed(), value: elapsed },
    { Icon: LayersIcon, label: m.stats_context(), value: count("contextTokens") },
  ];

  return (
    <ul
      aria-label={m.reply_stats()}
      class="border-line bg-muted text-fg-muted animate-in fade-in-0 slide-in-from-bottom-2 mx-4 -mb-4 flex flex-wrap justify-center gap-x-4 gap-y-0.5 rounded-t-2xl border border-b-0 px-4 pt-1.5 pb-5.5 text-xs duration-200 ease-out"
    >
      <For each={items}>
        {(item) => (
          <li>
            <Tooltip type="description">
              <TooltipTrigger
                render={(triggerProps) => <span {...omit(triggerProps, "type")} />}
                class="flex h-auto min-h-0 cursor-default items-center gap-1 rounded-none border-0 bg-transparent p-0 text-xs font-normal whitespace-nowrap shadow-none"
              >
                <item.Icon aria-hidden="true" class="size-3.5 shrink-0" />
                <span class="sr-only">{item.label}</span>
                <span class="text-fg tabular-nums">{item.value()}</span>
              </TooltipTrigger>
              <TooltipContent class={tooltipContent}>{item.label}</TooltipContent>
            </Tooltip>
          </li>
        )}
      </For>
    </ul>
  );
}
