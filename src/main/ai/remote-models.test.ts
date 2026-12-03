import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { listRemoteModels } from "./remote-models";

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

describe("listRemoteModels", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists OpenAI models sorted and deduplicated", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        data: [{ id: "gpt-4o" }, { id: "gpt-4o-mini" }, { id: "gpt-4o" }],
      }),
    );

    const ids = await listRemoteModels({ kind: "openai-chat", baseUrl: null }, "sk-123");
    expect(ids).toEqual(["gpt-4o", "gpt-4o-mini"]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("paginates Anthropic models and detects repeated cursors", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({ data: [{ id: "claude-a" }], has_more: true, last_id: "c1" }),
      )
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "claude-b" }], has_more: false }));

    const ids = await listRemoteModels({ kind: "anthropic", baseUrl: null }, "sk-ant");
    expect(ids).toEqual(["claude-a", "claude-b"]);

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({ data: [{ id: "claude-a" }], has_more: true, last_id: "loop" }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ data: [{ id: "claude-b" }], has_more: true, last_id: "loop" }),
      );

    await expect(
      listRemoteModels({ kind: "anthropic", baseUrl: null }, "sk-ant"),
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
  });

  it("filters Gemini non-chat models", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        models: [
          { name: "models/gemini-2.5-pro", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.5-tts", supportedGenerationMethods: ["generateContent"] },
          { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] },
        ],
      }),
    );

    const ids = await listRemoteModels({ kind: "gemini", baseUrl: null }, "gk-123");
    expect(ids).toEqual(["gemini-2.5-pro"]);
  });

  it("cancels response body on non-OK HTTP status", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const fakeResponse = {
      ok: false,
      status: 401,
      body: { cancel },
      headers: new Headers(),
    } as unknown as Response;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(fakeResponse);

    await expect(
      listRemoteModels({ kind: "openai-chat", baseUrl: null }, "bad-key"),
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("rejects oversized JSON responses", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const fakeResponse = {
      ok: true,
      status: 200,
      headers: new Headers({ "content-length": String(10 * 1024 * 1024) }),
      body: { cancel },
    } as unknown as Response;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(fakeResponse);

    await expect(
      listRemoteModels({ kind: "openai-chat", baseUrl: null }, "sk-123"),
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
