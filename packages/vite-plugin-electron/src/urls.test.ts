import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { rendererFile, rendererMatcher } from "./urls.js";

describe("rendererFile", () => {
  const root = path.resolve("/app/dist/renderer");
  const index = path.join(root, "index.html");

  it("serves static assets inside the renderer directory", () => {
    expect(rendererFile(root, "app://renderer/assets/index.js?v=1")).toBe(
      path.join(root, "assets", "index.js"),
    );
  });

  it("serves index.html for routes, malformed encoding and null bytes", () => {
    expect(rendererFile(root, "app://renderer/")).toBe(index);
    expect(rendererFile(root, "app://renderer/conversations/123")).toBe(index);
    expect(rendererFile(root, "app://renderer/%E0%A4%A.js")).toBe(index);
    expect(rendererFile(root, "app://renderer/index.js%00.png")).toBe(index);
  });

  it("never resolves outside the renderer directory", () => {
    expect(rendererFile(root, "app://renderer/../../etc/hosts.txt")).toBe(
      path.join(root, "etc", "hosts.txt"),
    );
    expect(rendererFile(root, "app://renderer/%2e%2e/%2e%2e/secret.txt")).toBe(
      path.join(root, "secret.txt"),
    );
    expect(rendererFile(root, "app://renderer/..%2F..%2Fsecret.txt")).toBe(index);
  });
});

describe("rendererMatcher", () => {
  it("matches the scheme and host of custom schemes, whose origin is opaque", () => {
    const isRendererURL = rendererMatcher("app://renderer/");
    expect(isRendererURL("app://renderer/settings")).toBe(true);
    expect(isRendererURL("app://other/")).toBe(false);
    expect(isRendererURL("data:text/html,hi")).toBe(false);
    expect(isRendererURL("not a url")).toBe(false);
  });

  it("matches the port of the dev server", () => {
    const isRendererURL = rendererMatcher("http://localhost:5173/");
    expect(isRendererURL("http://localhost:5173/chat")).toBe(true);
    expect(isRendererURL("http://localhost:3000/")).toBe(false);
    expect(isRendererURL("https://localhost:5173/")).toBe(false);
  });
});
