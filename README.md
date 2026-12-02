# AIO (All-In-One) AI

A local-first desktop AI chat client built with Electron, Solid 2, TanStack Router/Query/AI, oRPC, Drizzle ORM, and SQLite.

## Workspace Packages

- `packages/app` — Electron main process, preload bridge, custom `app://` protocol handler, and packaging config.
- `packages/backend` — Local oRPC router, SQLite/Drizzle persistence, multi-provider AI adapter layer (`openai-chat`, `openai-responses`, `anthropic`, `gemini`, `gemini-interactions`), and DeepSeek web tools.
- `packages/frontend` — Solid 2 + TanStack Router + TailwindCSS v4 + UI-SDK renderer with Paraglide i18n (`en`, `zh`).
- `packages/oxlint-plugin-tailwindcss` — Oxlint JS plugin wrapping `@tailwindcss/language-server`.
- `packages/solid-svgr` — Vite plugin compiling `.svg?solid` imports into Solid components.

## Development

Requires [Vite+](https://viteplus.dev/) (`vp`).

```bash
vp install
vp dev          # Start renderer HMR + Electron main/preload watch mode
vp check        # Format, lint (including Tailwind CSS), and type-check
vp check --fix  # Auto-fix formatting and lint issues
vp test         # Run workspace Vitest suite across all 5 packages
vp build        # Build renderer, main, and preload bundles
vp run pack     # Package installers with electron-builder
```

## Database & Migrations

SQLite runs in WAL mode (`PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;`) with `0600` file permissions on POSIX.

After editing `packages/backend/src/db/schema.ts`, generate a new migration:

```bash
vp run --filter @aio-ai/backend generate
```

Migrations under `packages/backend/drizzle/` are embedded at build time and applied automatically on startup.

## Data Directories (XDG)

Per-user directories follow the XDG Base Directory Specification (with `%APPDATA%` / `%LOCALAPPDATA%` fallbacks on Windows):

- **Config (`userData`)**: `$XDG_CONFIG_HOME/aio-ai` (default `~/.config/aio-ai`)
- **Data (`aio-ai.db`)**: `$XDG_DATA_HOME/aio-ai` (default `~/.local/share/aio-ai`)
- **Cache (`sessionData`)**: `$XDG_CACHE_HOME/aio-ai` (default `~/.cache/aio-ai`)

Provider and web-service API keys are encrypted at rest via Electron's `safeStorage` OS keyring integration (never stored in plaintext).
