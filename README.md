# AIO (All-In-One) AI

A local-first desktop AI chat client built with Electron, Solid 2, TanStack Router/Query/AI, oRPC, Drizzle ORM, and SQLite.

## Project Structure

The app is the root package, built by `@aio-ai/vite-plugin-electron`:

- `src/main` — Electron main process: window, custom `app://` protocol handler, IPC, plus the local oRPC router, SQLite/Drizzle persistence, multi-provider AI adapter layer (`openai-chat`, `openai-responses`, `anthropic`, `gemini`, `gemini-interactions`), and DeepSeek web tools. The renderer imports its `shared` and `types` modules via `#main/*`.
- `src/preload` — Preload bridge.
- `src/renderer` — Solid 2 + TanStack Router + TailwindCSS v4 + UI-SDK renderer with Paraglide i18n (`en`, `zh`; messages in `src/renderer/messages/`).

Workspace packages:

- `packages/vite-plugin-electron` — Vite plugin covering dev/build of the main, preload, and renderer environments.
- `packages/oxlint-plugin-tailwindcss` — Oxlint JS plugin wrapping `@tailwindcss/language-server`.
- `packages/solid-svgr` — Vite plugin compiling `.svg?solid` imports into Solid components.

## Development

Requires [Vite+](https://viteplus.dev/) (`vp`).

```bash
vp install
vp dev          # Start the renderer dev server (HMR) and Electron; main changes relaunch it
vp check        # Format, lint (including Tailwind CSS), and type-check
vp check --fix  # Auto-fix formatting and lint issues
vp test         # Run the Vitest suite
vp build        # Build the app directory, dist/
vp preview      # Run dist/ in Electron
vp run pack     # Package installers with electron-builder
```

## Database & Migrations

SQLite runs in WAL mode (`PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;`) with `0600` file permissions on POSIX.

After editing `src/main/db/schema.ts`, generate a new migration:

```bash
vp run generate
```

Migrations under `drizzle/` are embedded at build time and applied automatically on startup.

## Data Directories (XDG)

Per-user directories follow the XDG Base Directory Specification (with `%APPDATA%` / `%LOCALAPPDATA%` fallbacks on Windows):

- **Config (`userData`)**: `$XDG_CONFIG_HOME/aio-ai` (default `~/.config/aio-ai`)
- **Data (`aio-ai.db`)**: `$XDG_DATA_HOME/aio-ai` (default `~/.local/share/aio-ai`)
- **Cache (`sessionData`)**: `$XDG_CACHE_HOME/aio-ai` (default `~/.cache/aio-ai`)

Provider and web-service API keys are encrypted at rest via Electron's `safeStorage` OS keyring integration (never stored in plaintext).
