import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import { appDirs } from "./dirs";
import { parseExternalHttpUrl, resolveAppProtocolPath } from "./protocol";

describe("appDirs", () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it("honors absolute XDG variables and ignores relative ones", () => {
    if (process.platform === "win32") return;
    process.env.XDG_CONFIG_HOME = "/tmp/custom-config";
    process.env.XDG_DATA_HOME = "relative/path";
    delete process.env.XDG_CACHE_HOME;

    const dirs = appDirs("aio-ai");
    expect(dirs.config).toBe(path.join("/tmp/custom-config", "aio-ai"));
    expect(dirs.data).toBe(path.join(os.homedir(), ".local", "share", "aio-ai"));
    expect(dirs.cache).toBe(path.join(os.homedir(), ".cache", "aio-ai"));
  });
});

describe("resolveAppProtocolPath", () => {
  const root = path.resolve("/app/dist/renderer");

  it("resolves valid static assets inside rendererRoot", () => {
    expect(resolveAppProtocolPath(root, "app://renderer/assets/index.js")).toBe(
      path.join(root, "assets", "index.js"),
    );
  });

  it("falls back to index.html for SPA routes, traversal, null bytes, and malformed encoding", () => {
    const index = path.join(root, "index.html");
    expect(resolveAppProtocolPath(root, "app://renderer/conversations/123")).toBe(index);
    expect(resolveAppProtocolPath(root, "app://renderer/../../etc/passwd")).toBe(index);
    expect(resolveAppProtocolPath(root, "app://renderer/%2e%2e/%2e%2e/secret.txt")).toBe(index);
    expect(resolveAppProtocolPath(root, "app://renderer/%E0%A4%A.js")).toBe(index);
    expect(resolveAppProtocolPath(root, "app://renderer/index.js%00.png")).toBe(index);
  });
});

describe("parseExternalHttpUrl", () => {
  it("allows http and https URLs and blocks dangerous schemes", () => {
    expect(parseExternalHttpUrl("https://example.com/docs?q=1")).toBe(
      "https://example.com/docs?q=1",
    );
    expect(parseExternalHttpUrl("http://localhost:3000")).toBe("http://localhost:3000/");
    expect(parseExternalHttpUrl("javascript:alert(1)")).toBeNull();
    expect(parseExternalHttpUrl("file:///etc/passwd")).toBeNull();
    expect(parseExternalHttpUrl("data:text/html,hi")).toBeNull();
    expect(parseExternalHttpUrl(123)).toBeNull();
  });
});
