import os from "node:os";
import path from "node:path";

export interface AppDirs {
  config: string;
  data: string;
  cache: string;
}

// XDG Base Directory spec: a relative value is invalid and must be ignored.
function xdg(name: "XDG_CONFIG_HOME" | "XDG_DATA_HOME" | "XDG_CACHE_HOME"): string | undefined {
  const value = process.env[name];
  return value && path.isAbsolute(value) ? value : undefined;
}

/** Per-user directories for `name`, following XDG on every platform with Windows fallbacks. */
export function appDirs(name: string): AppDirs {
  const home = os.homedir();
  const config = xdg("XDG_CONFIG_HOME");
  const data = xdg("XDG_DATA_HOME");
  const cache = xdg("XDG_CACHE_HOME");

  if (process.platform === "win32") {
    const roaming = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    const local = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return {
      config: config ? path.join(config, name) : path.join(roaming, name),
      data: data ? path.join(data, name) : path.join(local, name),
      cache: cache ? path.join(cache, name) : path.join(local, name, "Cache"),
    };
  }

  return {
    config: path.join(config ?? path.join(home, ".config"), name),
    data: path.join(data ?? path.join(home, ".local", "share"), name),
    cache: path.join(cache ?? path.join(home, ".cache"), name),
  };
}
