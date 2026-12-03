import type { ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createBuilder,
  mergeConfig,
  type BuildEnvironmentOptions,
  type EnvironmentOptions,
  type Plugin,
  type PluginOption,
  type Rolldown,
  type UserConfig,
  type ViteDevServer,
} from "vite";

import {
  appManifest,
  MAIN_FILE,
  PRELOAD_FILE,
  readPackageJson,
  RENDERER_DIR,
  RENDERER_URL,
  resolveElectron,
  spawnElectron,
} from "./electron.ts";
import { ElectronMainEnvironment } from "./environment.ts";

export interface Options {
  main?: {
    /** @default "src/main/index.{ts,mts,js,mjs}" */
    entry?: string;
    /** Packages left out of the production bundle, e.g. native modules. */
    external?: string[];
  };
  preload?: {
    /** @default "src/preload/index.{ts,mts,js,mjs}", if it exists */
    entry?: string;
    /** Packages left out of the production bundle. */
    external?: string[];
  };
  renderer?: {
    /** Directory of `index.html`. @default "src/renderer" if it has an index.html, else the project root */
    root?: string;
    /** Plugins applied to the renderer only (Vite's `client` environment). */
    plugins?: PluginOption[];
  };
  /** PNG icon of unpackaged runs (`vite dev`, `vite preview`), see `icon` in the virtual module. */
  icon?: string;
}

interface Layout {
  /** Project root: Vite's `root` option, defaulting to the cwd. */
  root: string;
  /** App directory written by `vite build`. */
  outDir: string;
  main: { entry: string; external: string[] };
  preload?: { entry: string; external: string[] };
  renderer: { root: string };
  icon?: string;
}

const VIRTUAL_ID = "virtual:vite-plugin-electron";
/** Marks the config `watchPreload` builds the preload script with during `vite dev`. */
const PRELOAD_WATCH = "vite-plugin-electron:preload-watch";
const RESOLVED_VIRTUAL_ID = "\0" + VIRTUAL_ID;
const ENTRY_EXTENSIONS = [".ts", ".mts", ".js", ".mjs"];
/** Imports the main process and preload scripts get from the runtime, never bundled. */
const BUILTINS = [...builtinModules, /^node:/, "electron", /^electron\//, "original-fs"];
const BOOTSTRAP_URL = new URL("./bootstrap.js", import.meta.url).href;
/** Imported by the virtual module: run by the module runner in dev, bundled in build. */
const RUNTIME_PATH = fileURLToPath(new URL("./runtime.js", import.meta.url));

function resolveLayout(options: Options, config: UserConfig): Layout {
  const root = path.resolve(config.root ?? "");
  const entry = (explicit: string | undefined, convention: string) =>
    explicit
      ? path.resolve(root, explicit)
      : ENTRY_EXTENSIONS.map((ext) => path.join(root, convention + ext)).find(existsSync);

  const main = entry(options.main?.entry, "src/main/index");
  if (!main) {
    throw new Error(
      "[vite-plugin-electron] main process entry not found: create src/main/index.ts or set `main.entry`",
    );
  }
  const preload = entry(options.preload?.entry, "src/preload/index");
  const conventionalRenderer = path.join(root, "src/renderer");
  const renderer = options.renderer?.root
    ? path.resolve(root, options.renderer.root)
    : existsSync(path.join(conventionalRenderer, "index.html"))
      ? conventionalRenderer
      : root;

  return {
    root,
    outDir: path.resolve(root, config.build?.outDir ?? "dist"),
    main: { entry: main, external: options.main?.external ?? [] },
    preload:
      preload === undefined
        ? undefined
        : {
            entry: preload,
            external: options.preload?.external ?? [],
          },
    renderer: { root: renderer },
    icon: options.icon && path.resolve(root, options.icon),
  };
}

/** Code of the virtual module, see types.d.ts. */
function virtualModule(layout: Layout, dev: { url?: string; appDir?: string } | undefined) {
  const { preload, icon, outDir } = layout;
  const lines = [
    `import { devIcon, rendererMatcher, serveRenderer } from ${JSON.stringify(RUNTIME_PATH)};`,
  ];
  if (dev) {
    lines.push(
      `export const rendererURL = ${JSON.stringify(dev.url)};`,
      `export const preload = ${JSON.stringify(preload && path.join(dev.appDir!, PRELOAD_FILE))};`,
      `export const icon = ${icon ? `devIcon(${JSON.stringify(icon)})` : "undefined"};`,
    );
  } else {
    // Paths relative to the main bundle, wherever the app directory is.
    const mainDir = path.join(outDir, path.dirname(MAIN_FILE));
    const fromMain = (file: string) =>
      `fileURLToPath(new URL(${JSON.stringify(path.relative(mainDir, file).split(path.sep).join("/"))}, import.meta.url))`;
    lines.push(
      `import { fileURLToPath } from "node:url";`,
      `export const rendererURL = ${JSON.stringify(RENDERER_URL)};`,
      `serveRenderer(rendererURL, ${fromMain(path.join(outDir, RENDERER_DIR))});`,
      `export const preload = ${preload ? fromMain(path.join(outDir, PRELOAD_FILE)) : "undefined"};`,
      // The project's icon, for `vite preview`: packaged apps get `undefined`.
      `export const icon = ${icon ? `devIcon(${fromMain(icon)})` : "undefined"};`,
    );
  }
  lines.push(`export const isRendererURL = rendererMatcher(rendererURL);`);
  return lines.join("\n") + "\n";
}

/** A Node-flavoured environment producing a single `index` entry in `outDir`. */
function nodeEnvironment(
  entry: string,
  external: string[],
  outDir: string,
  output: NonNullable<BuildEnvironmentOptions["rolldownOptions"]>["output"],
  bundleDependencies: boolean,
): EnvironmentOptions {
  return {
    consumer: "server",
    resolve: {
      builtins: BUILTINS,
      external,
      ...(bundleDependencies && { noExternal: true }),
    },
    build: {
      outDir,
      emptyOutDir: true,
      copyPublicDir: false,
      // Electron ships the newest V8: nothing to down-level.
      target: "esnext",
      rolldownOptions: { input: { index: entry }, output },
    },
  };
}

/** Restricts plugins to the renderer, i.e. Vite's `client` environment. */
function rendererOnly(option: PluginOption): PluginOption {
  if (!option) return option;
  if (Array.isArray(option)) return option.map(rendererOnly);
  if (option instanceof Promise) return option.then(rendererOnly);
  const apply = "apply" in option ? option.apply : undefined;
  const applyToEnvironment = "applyToEnvironment" in option ? option.applyToEnvironment : undefined;
  return {
    ...option,
    // Not loaded at all by the preload build of `vite dev`: their global hooks
    // (config, configResolved, ...) would run a second time for nothing.
    apply: (config, env) =>
      !(PRELOAD_WATCH in config) &&
      (typeof apply === "function" ? apply(config, env) : (apply ?? env.command) === env.command),
    applyToEnvironment: (environment) =>
      environment.name === "client" && (applyToEnvironment?.(environment) ?? true),
  };
}

export default function electron(options: Options = {}): PluginOption[] {
  let layout: Layout;
  /** Dev server URL, known once the server listens. */
  let devUrl: string | undefined;
  /** Dev app directory, mirroring the layout of the production one. */
  let devAppDir: string | undefined;
  /** The app launched by `vite preview`. */
  let previewApp: ChildProcess | undefined;

  const plugin: Plugin = {
    name: "vite-plugin-electron",
    apply: () => !process.env.VITEST,

    config(config, { command, isPreview }) {
      layout = resolveLayout(options, config);
      const { main, preload, outDir } = layout;
      const build = command === "build";

      const environments: Record<string, EnvironmentOptions> = {
        client: {
          build: { outDir: path.join(outDir, RENDERER_DIR), emptyOutDir: true },
        },
        main: {
          ...nodeEnvironment(
            main.entry,
            main.external,
            path.join(outDir, path.dirname(MAIN_FILE)),
            // Chunks stay next to the entry: the virtual module resolves paths
            // relative to `import.meta.url`.
            { format: "es", entryFileNames: "[name].mjs", chunkFileNames: "[name]-[hash].mjs" },
            build,
          ),
          dev: {
            createEnvironment: (name, config) => new ElectronMainEnvironment(name, config),
          },
        },
      };
      // Sandboxed preload scripts can't load other files: always one CommonJS bundle.
      // In dev, it is built by a watcher, see `watchPreload`.
      if (preload && build) {
        environments.preload = nodeEnvironment(
          preload.entry,
          preload.external,
          path.join(outDir, path.dirname(PRELOAD_FILE)),
          { format: "cjs", entryFileNames: "[name].cjs", codeSplitting: false },
          true,
        );
      }

      return {
        root: layout.renderer.root,
        envDir: config.envDir === false ? false : path.resolve(layout.root, config.envDir ?? ""),
        builder: {},
        environments,
        // `vite preview` runs the built app in Electron, its static server is
        // useless: keep it off the network and off the user's ports.
        ...(isPreview && {
          preview: { host: "127.0.0.1", port: 0, strictPort: false, open: false },
        }),
      };
    },

    resolveId: {
      filter: { id: /^virtual:vite-plugin-electron$/ },
      handler: () => RESOLVED_VIRTUAL_ID,
    },

    load: {
      filter: { id: /^\0virtual:vite-plugin-electron$/ },
      handler() {
        if (this.environment.name !== "main") {
          this.error(`"${VIRTUAL_ID}" can only be imported by the main process`);
        }
        return virtualModule(
          layout,
          this.environment.mode === "dev" ? { url: devUrl, appDir: devAppDir } : undefined,
        );
      },
    },

    hotUpdate({ type, modules }) {
      const { environment } = this;
      if (!(environment instanceof ElectronMainEnvironment)) return;
      if (!modules.length) {
        // A file the app failed to import isn't in the module graph: any new
        // file may be it. Its importer was transformed with the import left
        // unresolved, transform everything again.
        if (type !== "create" || !environment.loadFailed) return;
        environment.moduleGraph.invalidateAll();
      }
      // Vite has already invalidated the changed modules: the relaunched
      // process fetches them fresh.
      void environment.restart();
      return [];
    },

    configureServer(server) {
      const main = server.environments.main;
      const { httpServer, config } = server;
      if (!(main instanceof ElectronMainEnvironment)) return;
      if (!httpServer) {
        config.logger.warn("[vite-plugin-electron] Electron is not launched in middleware mode");
        return;
      }

      const { root, preload } = layout;
      // Vite only watches its root, the renderer: files of the main process are
      // watched once loaded, so a file created to fix a failed import would be missed.
      server.watcher.add(path.dirname(layout.main.entry));
      const appDir = path.join(config.cacheDir, "electron");
      devAppDir = appDir;
      const ready = Promise.all([
        writeDevApp(appDir, root, layout.main.entry),
        preload && watchPreload(server, appDir),
      ]);

      main.onExit = (code, signal) => {
        // Quitting the app ends the session.
        if (code === 0) void server.close().then(() => process.exit());
        else {
          config.logger.error(
            `electron exited with ${signal ?? `code ${code}`}, save a main process file to relaunch it`,
            { timestamp: true },
          );
        }
      };

      httpServer.once("listening", async () => {
        devUrl = server.resolvedUrls!.local[0];
        try {
          const [, closePreload] = await ready;
          if (closePreload) httpServer.once("close", closePreload);
          main.launch({ electron: resolveElectron(root), appDir, cwd: root });
        } catch (error) {
          config.logger.error(`[vite-plugin-electron] ${String(error)}`, {
            error: error as Error,
          });
        }
      });
    },

    configurePreviewServer(server) {
      const { root, outDir } = layout;
      if (!existsSync(path.join(outDir, "package.json"))) {
        throw new Error(`[vite-plugin-electron] no app in ${outDir}, run \`vite build\` first`);
      }
      server.printUrls = () =>
        server.config.logger.info(`\n  electron ${path.relative(process.cwd(), outDir) || "."}\n`);
      // Its shortcuts (open in browser, ...) are about the static server.
      server.bindCLIShortcuts = () => {};
      previewApp = spawnElectron(resolveElectron(root), outDir, root, false);
      previewApp.once("exit", (code) => void server.close().then(() => process.exit(code ?? 0)));
    },

    closePreviewServer() {
      previewApp?.kill();
    },

    buildApp: {
      // After a `builder.buildApp` from the config, if any.
      order: "post",
      async handler(builder) {
        const pending = Object.values(builder.environments).filter(
          (environment) => !environment.isBuilt,
        );
        await Promise.all(pending.map((environment) => builder.build(environment)));

        const pkg = readPackageJson(layout.root);
        const dependencies: Record<string, string> = {};
        const external = [...layout.main.external, ...(layout.preload?.external ?? [])];
        for (const id of external) {
          // "pkg/sub" and "@scope/pkg/sub" are provided by "pkg" and "@scope/pkg".
          const name = id
            .split("/")
            .slice(0, id.startsWith("@") ? 2 : 1)
            .join("/");
          const version = pkg.dependencies?.[name] ?? pkg.optionalDependencies?.[name];
          if (!version) {
            builder.config.logger.warn(
              `[vite-plugin-electron] "${name}" is external but not in package.json dependencies: the packaged app won't have it`,
            );
          } else if (/^(workspace|file|link):/.test(version)) {
            throw new Error(
              `[vite-plugin-electron] "${id}" is external but "${name}@${version}" can't be installed in the packaged app: bundle it instead`,
            );
          } else if (version.startsWith("catalog:")) {
            // A pnpm catalog entry: use the version it resolved to.
            dependencies[name] = readPackageJson(
              path.join(layout.root, "node_modules", name),
            ).version!;
          } else dependencies[name] = version;
        }
        await writeFile(
          path.join(layout.outDir, "package.json"),
          appManifest(pkg, Object.keys(dependencies).length ? dependencies : undefined),
        );
      },
    },
  };

  return [plugin, rendererOnly(options.renderer?.plugins)];
}

/** Writes the dev app directory: same manifest as production, `main` boots the module runner. */
async function writeDevApp(appDir: string, root: string, entry: string) {
  await mkdir(path.join(appDir, path.dirname(MAIN_FILE)), { recursive: true });
  await Promise.all([
    writeFile(path.join(appDir, "package.json"), appManifest(readPackageJson(root))),
    writeFile(
      path.join(appDir, MAIN_FILE),
      `import { start } from ${JSON.stringify(BOOTSTRAP_URL)};\nawait start(${JSON.stringify(entry)});\n`,
    ),
  ]);
}

/**
 * Builds the preload script into `appDir` and rebuilds it on change, reloading the
 * renderer (which re-runs the preload script). Resolves after the first build,
 * with a function stopping the watcher.
 */
async function watchPreload(server: ViteDevServer, appDir: string): Promise<() => Promise<void>> {
  const { config } = server;
  // Same config, built in watch mode with the dev app directory as outDir.
  const builder = await createBuilder(
    mergeConfig(config.inlineConfig, {
      mode: config.mode,
      logLevel: "warn",
      clearScreen: false,
      build: { outDir: appDir, watch: {}, minify: false, sourcemap: "inline" },
      [PRELOAD_WATCH]: true,
    }),
  );
  const watcher = (await builder.build(builder.environments.preload!)) as Rolldown.RolldownWatcher;

  const { promise, resolve } = Promise.withResolvers<() => Promise<void>>();
  let initial = true;
  watcher.on("event", (event) => {
    if (event.code === "ERROR") void event.result.close();
    if (event.code !== "BUNDLE_END" && event.code !== "ERROR") return;
    if (initial) {
      initial = false;
      resolve(() => watcher.close());
    } else if (event.code === "BUNDLE_END") {
      config.logger.info("preload rebuilt, reloading renderer", {
        timestamp: true,
      });
      server.environments.client.hot.send({ type: "full-reload", path: "*" });
    }
  });
  return promise;
}
