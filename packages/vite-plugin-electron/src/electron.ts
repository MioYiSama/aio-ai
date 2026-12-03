import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * Layout of an Electron app directory. `vite build` writes it to `build.outDir`,
 * `vite dev` mirrors it in the cache dir, so `electron <dir>` works the same way
 * in both (same `package.json` → same app name, same `userData`).
 */
export const MAIN_FILE = "main/index.mjs";
export const PRELOAD_FILE = "preload/index.cjs";
export const RENDERER_DIR = "renderer";
/** Where the built renderer is served, see `serveRenderer` in runtime.js. */
export const RENDERER_URL = "app://renderer/";

/** Sent by the bootstrap when the main entry fails to load during `vite dev`. */
export const LOAD_FAILED_EVENT = "vite-plugin-electron:load-failed";

interface PackageJson {
  name?: string;
  productName?: string;
  version?: string;
  description?: string;
  author?: unknown;
  license?: string;
  homepage?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export function readPackageJson(root: string): PackageJson {
  return JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
}

/** The `package.json` of an app directory: project metadata + `main`, nothing else. */
export function appManifest(pkg: PackageJson, dependencies?: Record<string, string>): string {
  const { name, productName, version, description, author, license, homepage } = pkg;
  const manifest = {
    name,
    productName,
    version,
    description,
    author,
    license,
    homepage,
    main: MAIN_FILE,
    dependencies,
  };
  return JSON.stringify(manifest, null, 2) + "\n";
}

/** Path of the Electron binary installed in the project. */
export function resolveElectron(root: string): string {
  // The `electron` npm package exports the path of its binary.
  return createRequire(path.join(root, "package.json"))("electron");
}

export function spawnElectron(
  electron: string,
  appDir: string,
  cwd: string,
  ipc: boolean,
): ChildProcess {
  const env = { ...process.env };
  // Set by some terminals (e.g. VS Code's); it would turn Electron into plain Node.
  delete env.ELECTRON_RUN_AS_NODE;
  return spawn(electron, [appDir], {
    cwd,
    env,
    stdio: ipc ? ["inherit", "inherit", "inherit", "ipc"] : "inherit",
  });
}
