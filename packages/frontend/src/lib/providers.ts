import { PROVIDER_DEFAULTS, type ProviderKind, type ReasoningEffort } from "@aio-ai/backend/shared";
import type { ComponentProps } from "@solidjs/web";
import type { Component } from "solid-js";

import { AnthropicIcon, GeminiIcon, OpenAIIcon } from "../components/icons";
import { m } from "../paraglide/messages.js";

const providerIcons: Record<ProviderKind, Component<ComponentProps<"svg">>> = {
  "openai-chat": OpenAIIcon,
  "openai-responses": OpenAIIcon,
  anthropic: AnthropicIcon,
  gemini: GeminiIcon,
  "gemini-interactions": GeminiIcon,
};

// Product names, so they stay untranslated.
export const providerKinds: Record<
  ProviderKind,
  { label: string; baseUrl: string; icon: Component<ComponentProps<"svg">> }
> = {
  "openai-chat": { ...PROVIDER_DEFAULTS["openai-chat"], icon: providerIcons["openai-chat"] },
  "openai-responses": {
    ...PROVIDER_DEFAULTS["openai-responses"],
    icon: providerIcons["openai-responses"],
  },
  anthropic: { ...PROVIDER_DEFAULTS.anthropic, icon: providerIcons.anthropic },
  gemini: { ...PROVIDER_DEFAULTS.gemini, icon: providerIcons.gemini },
  "gemini-interactions": {
    ...PROVIDER_DEFAULTS["gemini-interactions"],
    icon: providerIcons["gemini-interactions"],
  },
};

const effortLabels: Record<ReasoningEffort, () => string> = {
  none: m.effort_none,
  minimal: m.effort_minimal,
  low: m.effort_low,
  medium: m.effort_medium,
  high: m.effort_high,
  xhigh: m.effort_xhigh,
  max: m.effort_max,
};

export function effortLabel(effort: ReasoningEffort): string {
  return effortLabels[effort]();
}
