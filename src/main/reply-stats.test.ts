import type { StreamChunk } from "@tanstack/ai";
import { describe, expect, it } from "vite-plus/test";

import { trackReplyStats } from "./reply-stats";

const chunk = (value: Record<string, unknown>) => value as unknown as StreamChunk;
const content = chunk({ type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "x" });
const finished = (usage?: unknown) => chunk({ type: "RUN_FINISHED", runId: "r", usage });

describe("trackReplyStats", () => {
  it("sums tokens and streaming time over model calls, keeping the latest call's context", () => {
    const track = trackReplyStats(1_000);
    track(content, 1_500);
    track(content, 2_500);
    expect(
      track(
        finished({
          promptTokens: 100,
          completionTokens: 20,
          totalTokens: 120,
          promptTokensDetails: { cachedTokens: 60 },
        }),
        2_600,
      ),
    ).toEqual({
      durationMs: 1_600,
      generationMs: 1_000,
      usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 60, contextTokens: 120 },
    });

    // A tool ran between the calls: that time counts toward the duration, not the speed.
    track(chunk({ type: "TOOL_CALL_ARGS", toolCallId: "t", delta: "{}" }), 5_000);
    track(content, 5_500);
    expect(
      track(
        finished([
          { inputTokens: 150, outputTokens: 30, totalTokens: 180, cachedInputTokens: 100 },
        ]),
        6_000,
      ),
    ).toEqual({
      durationMs: 5_000,
      generationMs: 1_500,
      usage: { inputTokens: 250, outputTokens: 50, cacheReadTokens: 160, contextTokens: 180 },
    });
  });

  it("keeps earlier usage when a call reports none", () => {
    const track = trackReplyStats(0);
    track(finished({ promptTokens: 10, completionTokens: 5, totalTokens: 15 }), 100);
    track(content, 200);
    expect(track(finished(), 300)).toEqual({
      durationMs: 300,
      generationMs: 0,
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, contextTokens: 15 },
    });
    expect(trackReplyStats(0)(finished(), 50)).toEqual({ durationMs: 50, generationMs: 0 });
  });
});
