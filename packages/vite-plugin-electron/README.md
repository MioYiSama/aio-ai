# @aio-ai/vite-plugin-electron

One Vite plugin for the whole `dev / build × main / preload / renderer` matrix of an Electron app:

- **Zero config**: main, preload and renderer are found by convention.
- **Unbundled dev**: the main process runs through Vite's module runner, modules are transformed on demand and dependencies load natively from `node_modules`.
- **Bundled build**: the output is a self-contained app directory. `electron dist` runs it, electron-builder and friends package it as is.

Built on Vite 8's Environment API: the renderer is Vite's regular `client` environment, the plugin adds the `main` and `preload` environments.

## Requirements

- Vite ≥ 8
- Electron ≥ 28 (the main process is loaded as ESM). Tested with Electron 45 and Vite 8.4.

## Getting started

This is a private workspace package. Add it to your package's `devDependencies`:

```json
"@aio-ai/vite-plugin-electron": "workspace:*"
```

```
src/
  main/index.ts        main process entry
  preload/index.ts     preload script (optional)
  renderer/index.html  renderer page
vite.config.ts
package.json
```

```ts
import electron from "@aio-ai/vite-plugin-electron";
// vite.config.ts
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [electron()],
});
```

```ts
// src/main/index.ts
import { app, BrowserWindow } from "electron";
import { preload, rendererURL } from "virtual:vite-plugin-electron";

app.whenReady().then(() => {
  const win = new BrowserWindow({ webPreferences: { preload } });
  win.loadURL(rendererURL);
});
```

Types, in any `.d.ts` included by your tsconfig:

```ts
/// <reference types="@aio-ai/vite-plugin-electron/types" />
```

```jsonc
// package.json
{
  "scripts": {
    "dev": "vite", // dev server + Electron
    "build": "vite build", // builds the app directory, dist/
    "preview": "vite preview", // runs dist/ in Electron
  },
}
```

## Options

Every option is optional. Paths are relative to the project root (Vite's `root` option, the current directory by default).

```ts
electron({
  main: {
    entry: "src/main/index.ts", // default: src/main/index.{ts,mts,js,mjs}
    external: ["better-sqlite3"], // packages left out of the bundle, e.g. native modules
  },
  preload: {
    entry: "src/preload/index.ts", // default: src/preload/index.*, no preload if missing
    external: [],
  },
  renderer: {
    root: "src/renderer", // default: src/renderer if it has an index.html, else the project root
    plugins: [react()], // plugins applied to the renderer only
  },
  icon: "assets/icon.png", // PNG icon of unpackaged runs, see `icon` below
});
```

### `virtual:vite-plugin-electron`

Main process only.

| Export          | Type                       | dev                                                        | build                                                     |
| --------------- | -------------------------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| `rendererURL`   | `string`                   | `http://localhost:5173/`                                   | `app://renderer/`                                         |
| `preload`       | `string \| undefined`      | absolute path of the preload script built in the cache dir | absolute path of `preload/index.cjs` in the app directory |
| `icon`          | `string \| undefined`      | absolute path of the `icon` option                         | same in `vite preview`, `undefined` in packaged apps      |
| `isRendererURL` | `(url: string) => boolean` | same scheme and host as `rendererURL`                      | same                                                      |

- Other pages: `new URL("settings.html", rendererURL)` works in dev and build.
- Without a preload script, `preload` is `undefined`, which `webPreferences.preload` accepts as is.
- Build paths are computed from `import.meta.url`, so they keep working inside an asar archive.
- In build, the plugin serves the renderer directory at `app://renderer/`, a standard and secure scheme: root-relative URLs, `fetch` and history routing work as on the dev server. Paths without an extension get `index.html`, paths can't escape the renderer directory.
- `icon` is for `BrowserWindow`'s `icon`; the plugin also sets it as the macOS Dock icon. Packaged apps carry the icon their packager embeds.
- `isRendererURL` is for trust checks (IPC senders, `will-navigate`): `URL#origin` is `"null"` for custom schemes, comparing origins would match any opaque URL.

### Renderer plugins

Plugins in the top-level `plugins` apply to every environment, main and preload included: that's how Vite works. Plugins that only handle their own file types (Vue, React, Tailwind, …) are fine there. For strict isolation, put them in `renderer.plugins`:

- Each plugin gets an `applyToEnvironment` restricting it to `client`. Its own `applyToEnvironment` and `apply` still apply.
- Global hooks (`config`, `configResolved`, …) still run, so framework plugins work as usual.
- Nested arrays, promises and `false` are accepted, as in `plugins`.
- Under Vitest, the core Electron plugin is skipped; renderer plugins still apply normally.

### Everything else

The plugin adds no configuration of its own, the rest is plain Vite config:

- Main or preload specific config goes in `environments.main` / `environments.preload`, e.g. `resolve.alias` or `define`.
- Renderer specific build config goes in `environments.client`. Top-level options such as `css` or `server` only concern the renderer anyway.
- The plugin sets Vite's internal `root` to the renderer directory: `publicDir` (default `src/renderer/public`) and relative paths in renderer plugins resolve from there. `.env` files are still read from the project root.

## Build and distribution

`vite build` builds the three environments in parallel into an app directory:

```
dist/
  package.json        name, productName, version, … + "main": "main/index.mjs"
  main/index.mjs      ESM, dependencies bundled
  preload/index.cjs   a single CommonJS file, dependencies bundled
  renderer/           index.html and assets, served at app://renderer/
```

- Every dependency is bundled except `electron`, Node built-ins and `external` packages: `dist/` needs no `node_modules`.
- `external` packages are listed in the `dependencies` of `dist/package.json`, with the versions from your `package.json`:
  - subpaths (`pkg/sub`) are looked up by package name (`pkg`);
  - pnpm `catalog:` versions are replaced by the installed version;
  - `workspace:`, `file:` and `link:` versions can't be installed in the packaged app: the build fails, bundle these packages instead.

### electron-builder

electron-builder supports the "two package.json" structure: point its app directory to `dist/`.

```jsonc
// package.json
{
  "scripts": {
    "package": "vite build && electron-builder",
  },
  "build": {
    "appId": "com.example.app",
    "directories": {
      "app": "dist", // the app directory built by the plugin
      "output": "release", // the default, dist, would collide with it
    },
  },
}
```

The app metadata (`name`, `productName`, `version`, `description`, `author`, …) is copied from your `package.json` to `dist/package.json`. The Electron version and the packaging config still come from your `package.json`.

## Design

### The matrix

|              | dev                                                                                                                                                | build                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **main**     | Unbundled. Vite's module runner runs in Electron and fetches transformed modules on demand; dependencies are imported natively from `node_modules` | ESM, dependencies bundled                |
| **preload**  | Bundled (a sandboxed preload script can't load other files), by a watcher using the same config; changes reload the renderer                       | A single CommonJS file                   |
| **renderer** | Vite dev server + HMR                                                                                                                              | Static files served at `app://renderer/` |

### dev: an unbundled main process

```mermaid
flowchart LR
  subgraph Vite[Vite dev server]
    Main[main environment]
    Client[client environment]
    Watch[preload watcher]
  end
  subgraph Electron
    Runner[module runner]
    Window[BrowserWindow]
  end
  Main <-- IPC pipe: module fetches --> Runner
  Client -- HTTP / HMR --> Window
  Watch -- builds preload/index.cjs --> Window
```

- The `main` environment is a custom `DevEnvironment` owning the Electron process. Electron is spawned with an IPC pipe, which serves as Vite's hot channel: the module runner fetches modules through it, never over the network.
- Electron emits `ready` only once the top-level `await` of its ESM entry has settled. While modules load, `app.isReady()` is `false` and APIs that must run before `ready`, such as `protocol.registerSchemesAsPrivileged`, keep working.
- No HMR in the main process: running modules again in place would create windows and register IPC handlers and event listeners twice. When any file used by the main process changes, the plugin closes the IPC pipe, the app quits gracefully through `app.quit()` (`before-quit` and friends run, the process is killed if it hasn't exited after 3 seconds), and Electron is launched again.
- When the entry fails to load (syntax error, import of a missing file, …), the process stays alive and prints the error. Fixing the file, or creating the missing one, relaunches the app.
- Quitting the app (exit code 0) stops the dev server. On a crash the dev server keeps running: save a file to relaunch.

### dev: preload

The preload script is built in watch mode with the same Vite config (minus `renderer.plugins`), so dev and build agree. Each rebuild sends a full reload to the renderer, which runs the preload script again. The main process is left alone.

### Same app identity in dev and production

In dev, the plugin writes an app directory mirroring `dist/` to `node_modules/.vite/electron/`: the same `package.json` metadata, a `main/index.mjs` starting the module runner, and `preload/index.cjs` written by the watcher. Electron is launched on this directory, so the app name and the `userData` path are the same in dev and production.

### preview

`vite preview` runs `dist/` in Electron. It prints no URLs and binds no browser shortcuts; the static server Vite requires only listens on a random port of `127.0.0.1`. Quitting the app ends the preview.

## Caveats

- Don't `await app.whenReady()` at the top level of the main entry: Electron waits for the entry to finish before emitting `ready`, both would wait forever. Use `app.whenReady().then(...)`.
- In dev, `app.getAppPath()` points to `node_modules/.vite/electron/`. Locate files next to your sources with `import.meta.dirname`. Access environment variables using static expressions such as `import.meta.env.DEV`; dynamic access is not supported by Vite's module runner.
- Electron is only launched when the dev server listens itself, not in middleware mode.
- In build, the plugin calls `protocol.registerSchemesAsPrivileged` for `app:`. Electron honours a single call: don't call it in the app, and don't use the `app:` scheme for anything else. The `app:` handler is registered on the default session only.
- `vite preview` stops the app with `kill()` (a production app has no IPC pipe), which is a hard kill on Windows.
