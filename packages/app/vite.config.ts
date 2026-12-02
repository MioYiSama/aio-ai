import { type ChildProcess, spawn } from "node:child_process";
import { builtinModules, createRequire } from "node:module";
import { resolve } from "node:path";

import {
  createBuilder,
  defineConfig,
  mergeConfig,
  type EnvironmentOptions,
  type Plugin,
  type Rolldown,
  type UserConfig,
  type ViteDevServer,
} from "vite";

import frontend from "../frontend/vite.config";

const appRoot = import.meta.dirname;
const outDir = resolve(appRoot, "dist");

interface ElectronEntry {
  input: string;
  format: "es" | "cjs";
  fileName: string;
}

// Electron's Node-side entries, each bundled by its own environment into `dist/`.
// The preload is CommonJS because sandboxed preloads cannot be ES modules.
const electronEntries: Record<string, ElectronEntry> = {
  main: { input: "src/main.ts", format: "es", fileName: "main.js" },
  preload: { input: "src/preload.ts", format: "cjs", fileName: "preload.cjs" },
};

const electronEnvironments = Object.fromEntries(
  Object.entries(electronEntries).map(([name, { input, format, fileName }]) => [
    name,
    {
      consumer: "server",
      resolve: { noExternal: true },
      build: {
        outDir,
        emptyOutDir: false, // `dist/renderer` lives here too
        rolldownOptions: {
          input: resolve(appRoot, input),
          external: ["electron", /^node:/, ...builtinModules],
          output: { format, entryFileNames: fileName },
        },
      },
    } satisfies EnvironmentOptions,
  ]),
);
const electronNames = Object.keys(electronEnvironments);

// `vp dev`: the dev server serves the renderer with HMR, while the Electron entries are
// rebuilt in watch mode and Electron is relaunched once all of them have built, then
// after every clean rebuild.
async function startElectron(server: ViteDevServer) {
  const electronPath = createRequire(import.meta.url)("electron") as string;
  const env = { ...process.env, VITE_DEV_SERVER_URL: server.resolvedUrls!.local[0] };

  let electron: ChildProcess | undefined;
  let closing = false;
  let generation = 0;

  const stop = (): Promise<void> => {
    const child = electron;
    electron = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      return Promise.resolve();
    }
    return new Promise((resolveExit) => {
      const timer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
        }
      }, 3000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolveExit();
      });
      child.kill();
    });
  };

  let relaunchChain = Promise.resolve();
  const scheduleRelaunch = () => {
    const targetGen = ++generation;
    relaunchChain = relaunchChain
      .then(async () => {
        if (closing || targetGen !== generation) return;
        await stop();
        if (closing || targetGen !== generation) return;
        const child = spawn(electronPath, ["."], { cwd: appRoot, stdio: "inherit", env });
        // Quitting the app, as opposed to being killed by a relaunch, ends the dev session.
        child.once("exit", () => {
          if (!closing && electron === child) {
            electron = undefined;
            void server.close().then(() => process.exit());
          }
        });
        electron = child;
      })
      .catch((error) => {
        console.error("[electron-dev] Relaunch failed:", error);
      });
  };

  const builder = await createBuilder({
    configFile: server.config.configFile,
    mode: server.config.mode,
    environments: Object.fromEntries(
      electronNames.map((name) => [name, { build: { watch: {}, sourcemap: true } }]),
    ),
  });
  const pending = new Set(electronNames);
  const failed = new Set<string>();
  const watchers = await Promise.all(
    electronNames.map(async (name) => {
      const watcher = (await builder.build(
        builder.environments[name]!,
      )) as Rolldown.RolldownWatcher;
      // Subscribe right away so a fast first build is not missed while others start.
      watcher.on("event", (event) => {
        if (event.code === "START") {
          failed.delete(name);
          return;
        }
        if (event.code === "ERROR") {
          failed.add(name);
          return;
        }
        if (event.code === "END") {
          pending.delete(name);
          if (pending.size === 0 && failed.size === 0) scheduleRelaunch();
        }
      });
      return watcher;
    }),
  );

  server.httpServer!.once("close", () => {
    closing = true;
    void stop();
    for (const watcher of watchers) void watcher.close();
  });
}

const electronDev: Plugin = {
  name: "aio-ai:electron-dev",
  apply: "serve",
  configureServer(server) {
    server.httpServer?.once("listening", () => void startElectron(server));
  },
};

// The renderer is the frontend package, whose plugins (e.g. the router generator) resolve
// paths against the root. vite-plus loads this file with an inline `root: cwd` that beats
// the `root` field, but not a plugin's `config` hook.
const frontendRoot: Plugin = {
  name: "aio-ai:frontend-root",
  config: () => ({ root: resolve(appRoot, "../frontend") }),
};

export default defineConfig(
  mergeConfig(frontend, {
    environments: {
      client: { build: { outDir: resolve(outDir, "renderer"), emptyOutDir: true } },
      ...electronEnvironments,
    },
    // Opt into building every environment; the default builds them in declaration order.
    builder: {},
    plugins: [frontendRoot, electronDev],
  } satisfies UserConfig),
);
