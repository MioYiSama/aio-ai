import { fromSpecTokenUsage, type StreamChunk } from "@tanstack/ai";

import type { ReplyStats } from "#main/shared.ts";

/**
 * Folds a reply's stream into its stats. Returns them at each model call's `RUN_FINISHED`, the
 * chunk that carries the call's usage. Speed counts only the time output was streaming, so
 * waiting for the first token and running tools don't drag it down.
 */
export function trackReplyStats(startedAt: number) {
  let stats: ReplyStats = { durationMs: 0, generationMs: 0 };
  let firstOutputAt: number | undefined;
  let lastOutputAt = 0;

  return (chunk: StreamChunk, now: number): ReplyStats | undefined => {
    switch (chunk.type) {
      case "TEXT_MESSAGE_CONTENT":
      case "REASONING_MESSAGE_CONTENT":
      case "TOOL_CALL_ARGS":
        firstOutputAt ??= now;
        lastOutputAt = now;
        return;
      case "RUN_FINISHED": {
        const usage = Array.isArray(chunk.usage) ? fromSpecTokenUsage(chunk.usage) : chunk.usage;
        stats = {
          durationMs: now - startedAt,
          generationMs:
            stats.generationMs + (firstOutputAt === undefined ? 0 : lastOutputAt - firstOutputAt),
          usage: usage
            ? {
                inputTokens: (stats.usage?.inputTokens ?? 0) + usage.promptTokens,
                outputTokens: (stats.usage?.outputTokens ?? 0) + usage.completionTokens,
                cacheReadTokens:
                  (stats.usage?.cacheReadTokens ?? 0) +
                  (usage.promptTokensDetails?.cachedTokens ?? 0),
                contextTokens: usage.promptTokens + usage.completionTokens,
              }
            : stats.usage,
        };
        firstOutputAt = undefined;
        return stats;
      }
    }
  };
}
