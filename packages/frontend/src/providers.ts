import type { ProviderKind, ReasoningEffort } from "@aio-ai/backend/shared";
import type { ComponentProps } from "@solidjs/web";
import type { Component } from "solid-js";

import { AnthropicIcon, GeminiIcon, OpenAIIcon } from "./components/icons";
import { m } from "./paraglide/messages.js";

// Product names, so they stay untranslated.
export const providerKinds: Record<
  ProviderKind,
  { label: string; baseUrl: string; icon: Component<ComponentProps<"svg">> }
> = {
  "openai-chat": {
    label: "OpenAI Chat Completions",
    baseUrl: "https://api.openai.com/v1",
    icon: OpenAIIcon,
  },
  "openai-responses": {
    label: "OpenAI Responses",
    baseUrl: "https://api.openai.com/v1",
    icon: OpenAIIcon,
  },
  anthropic: {
    label: "Anthropic Messages",
    baseUrl: "https://api.anthropic.com",
    icon: AnthropicIcon,
  },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    icon: GeminiIcon,
  },
  "gemini-interactions": {
    label: "Google Interactions",
    baseUrl: "https://generativelanguage.googleapis.com",
    icon: GeminiIcon,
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
