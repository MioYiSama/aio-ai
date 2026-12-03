import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import { appDirs } from "./dirs";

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
