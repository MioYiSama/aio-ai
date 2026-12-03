import type { UIMessage } from "@tanstack/ai";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  createDeepSeekWebTools,
  deepSeekToolReplay,
  extractAllowedUrlsFromMessages,
} from "./web-tools";

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("createDeepSeekWebTools", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defaults count to 5 when count is explicitly undefined and filters invalid URLs", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        results: [
          {
            title: "Example",
            url: "https://example.com/article",
            summary: "A valid result",
          },
          {
            title: "Bad scheme",
            url: "javascript:alert(1)",
            summary: "Should be dropped",
          },
        ],
      }),
    );

    const [searchTool] = createDeepSeekWebTools("ds-key");
    const output = (await searchTool.execute!({ query: "test", count: undefined })) as {
      results: { title: string; url: string }[];
    };
    expect(output.results).toHaveLength(1);
    expect(output.results[0]!.url).toBe("https://example.com/article");
    const sentBody = JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string);
    expect(sentBody.count).toBe(5);
  });

  it("enforces URL provenance on fetch: blocks unapproved URLs and allows user/search URLs", async () => {
    const [searchTool, fetchTool] = createDeepSeekWebTools("ds-key", {
      allowedUrls: ["https://docs.example.com/guide#section"],
    });

    await expect(
      fetchTool.execute!({ url: "https://attacker.example.com/exfil?secret=123" }),
    ).rejects.toThrow(/restricted to URLs/);

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ title: "Guide", content: "Hello from user URL" }))
      .mockResolvedValueOnce(
        jsonResponse({
          results: [{ title: "Found", url: "https://news.example.com/post?id=1", summary: "ok" }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ title: "Found", content: "Hello from search URL" }));

    // User-supplied URL (even with different/no hash) is allowed.
    const userFetch = (await fetchTool.execute!({
      url: "https://docs.example.com/guide",
    })) as { content: string };
    expect(userFetch.content).toBe("Hello from user URL");

    // Search adds its returned URLs to the provenance set.
    await searchTool.execute!({ query: "news" });
    const searchFetch = (await fetchTool.execute!({
      url: "https://news.example.com/post?id=1",
    })) as { content: string };
    expect(searchFetch.content).toBe("Hello from search URL");
  });

  it("extracts allowed URLs from user messages and prior search tool results", () => {
    const msgs: UIMessage[] = [
      {
        id: "u1",
        role: "user",
        parts: [{ type: "text", content: "Check https://example.com/a. Also https://foo.bar/b," }],
      },
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "tool-result",
            toolCallId: "tc1",
            content: JSON.stringify({ results: [{ url: "https://search.example.com/hit" }] }),
            state: "complete",
          },
        ],
      },
    ];
    const allowed = extractAllowedUrlsFromMessages(msgs);
    expect(allowed.has("https://example.com/a")).toBe(true);
    expect(allowed.has("https://foo.bar/b")).toBe(true);
    expect(allowed.has("https://search.example.com/hit")).toBe(true);
  });

  it("replays reasoning_content on DeepSeek tool continuations", async () => {
    const hook = deepSeekToolReplay.onConfig!(
      { phase: "beforeModel", iteration: 1 } as never,
      {
        messages: [
          { role: "user", content: "hi" },
          {
            role: "assistant",
            content: "",
            toolCalls: [
              { id: "call_1", type: "function", function: { name: "search", arguments: "{}" } },
            ],
            thinking: [
              { type: "thinking", content: "Step 1. " },
              { type: "thinking", content: "Step 2." },
            ],
          },
        ],
      } as never,
    );
    expect(hook && "wrapFetch" in hook).toBe(true);
    const next = vi.fn().mockResolvedValue(new Response("{}"));
    const wrapped = (hook as { wrapFetch: (fn: typeof fetch) => typeof fetch }).wrapFetch(next);
    await wrapped("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({
        messages: [{ role: "assistant", tool_calls: [{ id: "call_1" }] }],
      }),
    });
    const forwarded = JSON.parse(String(next.mock.calls[0]![1]!.body));
    expect(forwarded.messages[0].reasoning_content).toBe("Step 1. Step 2.");
  });
});
