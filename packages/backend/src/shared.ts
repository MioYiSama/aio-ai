export const PROVIDER_KINDS = [
  "openai-chat",
  "openai-responses",
  "anthropic",
  "gemini",
  "gemini-interactions",
] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export interface ProviderKindSpec {
  readonly label: string;
  readonly baseUrl: string;
  readonly modelsPath: string;
  readonly requiresApiKey: boolean;
}

export const PROVIDER_DEFAULTS: Record<ProviderKind, ProviderKindSpec> = {
  "openai-chat": {
    label: "OpenAI Chat Completions",
    baseUrl: "https://api.openai.com/v1",
    modelsPath: "/models",
    requiresApiKey: false,
  },
  "openai-responses": {
    label: "OpenAI Responses",
    baseUrl: "https://api.openai.com/v1",
    modelsPath: "/models",
    requiresApiKey: true,
  },
  anthropic: {
    label: "Anthropic Messages",
    baseUrl: "https://api.anthropic.com",
    modelsPath: "/v1/models",
    requiresApiKey: true,
  },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    modelsPath: "/v1beta/models",
    requiresApiKey: true,
  },
  "gemini-interactions": {
    label: "Google Interactions",
    baseUrl: "https://generativelanguage.googleapis.com",
    modelsPath: "/v1beta/models",
    requiresApiKey: true,
  },
};

export const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];
export const DEFAULT_REASONING_EFFORT: ReasoningEffort = "medium";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function isTheme(value: unknown): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

export const IPC_CHANNELS = {
  START_ORPC_SERVER: "start-orpc-server",
  START_ORPC_CLIENT: "start-orpc-client",
  SET_THEME: "set-theme",
  OPEN_EXTERNAL: "open-external",
} as const;

/** Matches `--color-canvas` and `--color-fg` in the frontend's `index.css`. */
export const TITLEBAR_OVERLAY_COLORS = {
  dark: { color: "#0D0E12", symbolColor: "#F5F2EA" },
  light: { color: "#F5F2EA", symbolColor: "#15171C" },
} as const;

/** Usage and timing of one reply so far, stamped on its assistant messages as `metadata.aio.stats`. */
export interface ReplyStats {
  /** From the request to the end of the latest model call. */
  durationMs: number;
  /** Time spent streaming output, summed over model calls. */
  generationMs: number;
  /** Absent while the provider has reported no usage. */
  usage?: {
    /** Summed over model calls, like `outputTokens` and `cacheReadTokens`. */
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    /** Prompt plus output of the latest model call: what the conversation fills now. */
    contextTokens: number;
  };
}

export function extractMessageText(
  message: { parts: readonly { type: string; content?: unknown }[] } | undefined,
  separator = "\n",
): string {
  if (!message) return "";
  const chunks: string[] = [];
  for (const part of message.parts) {
    if (part.type === "text" && typeof part.content === "string") {
      chunks.push(part.content);
    }
  }
  return chunks.join(separator);
}
