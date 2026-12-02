# Multi-provider chat, Drizzle/SQLite persistence, XDG data dirs

## Context

Request (verbatim intent): (1) providers of five kinds — OpenAI `/chat/completions`, OpenAI `/responses`, Anthropic `/messages`, Google `streamGenerateContent`, Google `/interactions`; (2) each provider has its own user-added models, managed in the Settings dialog; (3) a working chat in the frontend, with a model picker and a reasoning-effort picker (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`) in the composer; (4) Drizzle ORM v1 rc + SQLite, data stored per XDG Base Directory (Windows equivalent). Follow-up asks: a dedicated "small model" in Settings used to summarize conversation titles; `@tanstack/ai-solid` doesn't support Solid 2, so write our own Solid 2 binding over `@tanstack/ai-client`; render replies with TanStack Markdown.

End state: projects, conversations, messages, providers, models, and settings live in `<data>/aio-ai/aio-ai.db`; API keys are encrypted with Electron `safeStorage`; a conversation streams replies through oRPC over the existing MessagePort; replies keep streaming in the background when the user switches tabs.

Repo rules that apply to every step (from `AGENTS.md`): run `vp check`; `package.json` subpath imports, not tsconfig paths; UI-SDK + Tailwind v4; read skills `design-taste-frontend` (UI), `humanizer-zh` (zh strings), `solid-2.0` + `solid-2.0-cheatsheet` (all Solid code), `ui-sdk`, `drizzle` before writing that code; treat every Solid dev diagnostic as a bug (`.agents/skills/reactivity-diagnostics/SKILL.md`); TanStack Query with `staleTime: Infinity`, mutations write results via `setQueryData`, never invalidate; edit messages only in `packages/frontend/messages/{en,zh}.json` (read `packages/frontend/project.inlang/README.md` first).

## Approach

### Step 1 — Dependencies and config

- `pnpm-workspace.yaml` `catalog:` add `"@tanstack/markdown": ^1.2.1` (catalogMode is strict). `drizzle-orm`/`drizzle-kit` `1.0.0-rc.6` are already in the catalog and in `packages/backend/package.json` (uncommitted user change — keep it).
- `packages/frontend/package.json` dependencies: `"@tanstack/markdown": "catalog:"`.
- `packages/backend/package.json`:
  - `exports` add `"./shared": "./src/shared.ts"`.
  - devDependencies add `"vite": "catalog:"` (for `vite/client` types of `import.meta.glob`).
  - add `"scripts": { "generate": "drizzle-kit generate" }`.
- `packages/backend/tsconfig.json`: `"types": ["node", "vite/client"]`.
- Root `vite.config.ts`: append `"packages/backend/drizzle"` to `ignorePatterns` (generated SQL/snapshot files must not be linted/formatted).
- Run `vp install` from the repo root.

### Step 2 — XDG directories (packages/app)

New `packages/app/src/dirs.ts` exporting `appDirs(name: string): { config: string; data: string; cache: string }`:

- An `XDG_*_HOME` env var counts only if set and `path.isAbsolute` (XDG spec: relative values are ignored).
- Linux/macOS: config = `$XDG_CONFIG_HOME` or `~/.config`; data = `$XDG_DATA_HOME` or `~/.local/share`; cache = `$XDG_CACHE_HOME` or `~/.cache`; each joined with `name`.
- Windows (`process.platform === "win32"`): XDG vars still win when set (joined with `name`); otherwise config = `%APPDATA%\<name>` (fallback `~\AppData\Roaming`), data = `%LOCALAPPDATA%\<name>` (fallback `~\AppData\Local`), cache = `%LOCALAPPDATA%\<name>\Cache`.

In `packages/app/src/main.ts`, at module top level (before `app.whenReady()`; `setPath` must run before `ready`):

```ts
const dirs = appDirs("aio-ai");
app.setPath("userData", dirs.config);
app.setPath("sessionData", dirs.cache);
```

Same directory name in dev and packaged builds.

### Step 3 — Database layer (packages/backend)

Delete `packages/backend/src/db.ts` (in-memory Maps). Create:

**`src/shared.ts`** (runtime constants, no Node imports — the frontend imports it):

```ts
export const PROVIDER_KINDS = [
  "openai-chat",
  "openai-responses",
  "anthropic",
  "gemini",
  "gemini-interactions",
] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];
export const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];
export const DEFAULT_REASONING_EFFORT: ReasoningEffort = "medium";
```

**`src/db/schema.ts`** — `sqliteTable` from `drizzle-orm/sqlite-core`, snake_case column names, timestamps `integer(..., { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date())`, ids `text().primaryKey().$defaultFn(() => crypto.randomUUID())`. Extra config uses the array form `(t) => [...]` (object form is deprecated in rc.6).

| table                                                                                                        | columns                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `providers`                                                                                                  | `id`, `name` text notNull, `kind` text notNull `.$type<ProviderKind>()`, `base_url` text nullable, `api_key` `blob({ mode: "buffer" })` nullable (safeStorage ciphertext), `created_at`                                                                                                                                                                                                                        |
| `models`                                                                                                     | `id`, `provider_id` text notNull `.references(() => providers.id, { onDelete: "cascade" })`, `name` text notNull (the wire model id, e.g. `gpt-5.5`), `created_at`; `uniqueIndex("models_provider_id_name_unique").on(t.providerId, t.name)`                                                                                                                                                                   |
| `settings`                                                                                                   | `id` integer primaryKey (always `1`), `small_model_id` text nullable `.references(() => models.id, { onDelete: "set null" })`                                                                                                                                                                                                                                                                                  |
| `projects`                                                                                                   | `id`, `name` text notNull, `created_at`                                                                                                                                                                                                                                                                                                                                                                        |
| `conversations`                                                                                              | `id`, `title` text nullable, `project_id` text nullable FK projects cascade, `model_id` text nullable FK models `set null`, `reasoning_effort` text notNull `.$type<ReasoningEffort>().default("medium")`, `created_at`                                                                                                                                                                                        |
| `messages`                                                                                                   | `id` text primaryKey (the UIMessage id), `conversation_id` text notNull FK conversations cascade, `role` text notNull `.$type<UIMessage["role"]>()`, `parts` `text({ mode: "json" }).$type<UIMessage["parts"]>().notNull()`, `metadata` `text({ mode: "json" }).$type<Record<string, unknown>>()` nullable, `created_at`; `index("messages_conversation_id_created_at_idx").on(t.conversationId, t.createdAt)` |
| (`UIMessage` type from `@tanstack/ai`.) No `defineRelations`: provider→models is assembled with two queries. |

**`packages/backend/drizzle.config.ts`**:

```ts
import { defineConfig } from "drizzle-kit";
export default defineConfig({ dialect: "sqlite", schema: "./src/db/schema.ts", out: "./drizzle" });
```

Then run `vpr -C packages/backend generate --name init` (offline; no driver needed). Output: `packages/backend/drizzle/<YYYYMMDDHHMMSS>_init/{migration.sql,snapshot.json}`. If `vpr` can't forward the flag, run `pnpm -C packages/backend exec drizzle-kit generate --name init`.

**`src/db/index.ts`**:

```ts
import { DatabaseSync } from "node:sqlite"; // Electron 45.5 = Node 24.22, no flag needed

import { readMigrationsFromRecord } from "drizzle-orm/migrator.utils";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrateSync } from "drizzle-orm/sqlite-core";

import * as schema from "./schema";

const migrationFiles = import.meta.glob<string>("../../drizzle/*/migration.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const client = new DatabaseSync(path);
  client.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const db = drizzle({ client, schema });
  // Keys are the migration folder names (timestamp prefix → folderMillis).
  migrateSync(
    readMigrationsFromRecord(
      Object.fromEntries(
        Object.entries(migrationFiles).map(([file, sql]) => [file.split("/").at(-2)!, sql]),
      ),
    ),
    db._.session,
  );
  return db;
}
export type Database = ReturnType<typeof openDatabase>;
```

The node-sqlite `migrate()` wrapper reads the folder from disk, which the single-file Electron bundle doesn't ship — hence the glob + `migrateSync`. If `drizzle({ client, schema })` is rejected by rc.6 types, use `drizzle({ client })` (queries use the table objects directly). If `migrateSync` returns a `MigratorInitFailResponse`, throw an `Error` with it serialized.

**`src/context.ts`**:

```ts
export interface Secrets {
  encrypt(plain: string): Uint8Array;
  decrypt(cipher: Uint8Array): string;
}
export interface Context {
  db: Database;
  secrets: Secrets;
}
export const base = os.$context<Context>();
```

Every procedure (existing and new) is built from `base` instead of `os`.

**`src/index.ts`** replaces the exported `handler` constant:

```ts
export function createBackend(options: { databasePath: string; secrets: Secrets }) {
  const context: Context = { db: openDatabase(options.databasePath), secrets: options.secrets };
  const handler = new RPCHandler(router);
  return {
    upgrade(port: Parameters<typeof handler.upgrade>[0]) {
      handler.upgrade(port, { context });
    },
  };
}
```

`main.ts` (inside `whenReady`, before `ipcMain.on("start-orpc-server")`): `const backend = createBackend({ databasePath: path.join(dirs.data, "aio-ai.db"), secrets: { encrypt: (s) => safeStorage.encryptString(s), decrypt: (b) => safeStorage.decryptString(Buffer.from(b)) } })`; the IPC handler calls `backend.upgrade(port)` then `port.start()`. Remove the `handler` import.

### Step 4 — CRUD routes (packages/backend/src/routes)

Rewrite `projects.ts` and `conversations.ts` on Drizzle (same behavior: projects ordered by `created_at` asc; conversations by `created_at` desc; empty project name → `BAD_REQUEST`; unknown project → `NOT_FOUND`). Router (`routes/index.ts`) becomes:
`{ chat, conversations, messages, models, projects, providers, settings }`, each `os.lazy(() => import("./<name>"))`.

Return shapes (Dates survive the default RPC serializer):

```ts
type Conversation = {
  id: string;
  title: string | null;
  projectId: string | null;
  modelId: string | null;
  reasoningEffort: ReasoningEffort;
  createdAt: Date;
};
type ModelView = { id: string; providerId: string; name: string; createdAt: Date };
type ProviderView = {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string | null;
  hasApiKey: boolean;
  createdAt: Date;
  models: ModelView[];
};
type AppSettings = { smallModelId: string | null };
```

The API key never leaves the backend.

- `conversations.create({ projectId })`: new row copies `model_id` + `reasoning_effort` from the newest conversation (`order by created_at desc limit 1`) that has a non-null `model_id`; otherwise `null` + `"medium"`.
- `conversations.update({ id, modelId?: string | null, reasoningEffort?: ReasoningEffort })` → `Conversation`. Unknown id → `NOT_FOUND`; non-null `modelId` not in `models` → `NOT_FOUND`; effort not in `REASONING_EFFORTS` → `BAD_REQUEST`.
- `conversations.generateTitle({ id })` → `Conversation` — Step 6.
- `messages.list({ conversationId })` → `UIMessage[]` (`{ id, role, parts, metadata ?? undefined, createdAt }`) ordered by `created_at` asc then `rowid` (`sql\`rowid\``).
- `providers.list()` → `ProviderView[]` (providers by `created_at` asc; models by `created_at` asc grouped in JS).
- `providers.create({ name, kind, baseUrl: string | null, apiKey: string })` → `ProviderView`; `providers.update({ id, name, kind, baseUrl: string | null, apiKey?: string })` → `ProviderView` (`apiKey` omitted = keep stored key; empty string on create = no key). Validation for both: trimmed `name` non-empty, `kind` in `PROVIDER_KINDS`, `baseUrl` trimmed (empty → `null`) must parse with `new URL()` — else `BAD_REQUEST`. Unknown id → `NOT_FOUND`. Store `secrets.encrypt(apiKey)` when non-empty.
- `providers.remove({ id })` → `void` (FK cascade removes models; conversations/settings get `null`).
- `models.create({ providerId, name })` → `ModelView`; trimmed name non-empty else `BAD_REQUEST`; unknown provider → `NOT_FOUND`; duplicate `(provider_id, name)` → `CONFLICT` (check with a select before insert). `models.remove({ id })` → `void`.
- `settings.get()` → `AppSettings` (row 1, or `{ smallModelId: null }` when absent); `settings.update({ smallModelId: string | null })` → `AppSettings` via insert … `onConflictDoUpdate` on `id`; unknown model → `NOT_FOUND`.

### Step 5 — Provider adapters and reasoning (packages/backend/src/ai.ts)

One module, `src/ai.ts`, owning adapter construction:

```ts
export interface ChatTarget {
  provider: typeof providers.$inferSelect;
  model: typeof models.$inferSelect;
}
export function loadTarget(db: Database, modelId: string): ChatTarget; // NOT_FOUND ORPCError if missing
export function createChatOptions(
  target: ChatTarget,
  secrets: Secrets,
  effort: ReasoningEffort | null,
  messages: UIMessage[],
): {
  adapter: AnyTextAdapter;
  messages: UIMessage[];
  reasoning?: ReasoningLevel;
  modelOptions?: Record<string, unknown>;
};
```

(`AnyTextAdapter`, `ReasoningLevel`, `UIMessage` from `@tanstack/ai`.) `apiKey = provider.apiKey ? secrets.decrypt(provider.apiKey) : ""`; `baseURL = provider.baseUrl ?? undefined`. Model names are runtime strings, so cast them to each factory's model union (`name as (typeof OPENAI_CHAT_MODELS)[number]`, etc.).

| kind                  | factory (explicit key)                                                        | import                             |
| --------------------- | ----------------------------------------------------------------------------- | ---------------------------------- |
| `openai-chat`         | `createOpenaiChatCompletions(name, apiKey, { baseURL })`                      | `@tanstack/ai-openai`              |
| `openai-responses`    | `createOpenaiChat(name, apiKey, { baseURL })` (this is the Responses adapter) | `@tanstack/ai-openai`              |
| `anthropic`           | `createAnthropicChat(name, apiKey, { baseURL, fetch? })`                      | `@tanstack/ai-anthropic`           |
| `gemini`              | `createGeminiChat(name, apiKey, { baseURL })` (`generateContentStream`)       | `@tanstack/ai-gemini`              |
| `gemini-interactions` | `createGeminiTextInteractions(name, apiKey, { baseURL })`                     | `@tanstack/ai-gemini/experimental` |

Reasoning (`effort === null` → send nothing; used for titles):

- Library lookup tables are keyed by exact catalog names and silently send nothing for other names. So: a model is a **catalog model** when its name is in `OPENAI_CHAT_MODELS` (both OpenAI kinds), `ANTHROPIC_MODELS` (anthropic), or `GEMINI_MODELS` (both Gemini kinds) — all exported from the package roots.
- Catalog model → `reasoning: effort === "none" ? "off" : effort` (library clamps to the model's levels and maps the wire fields). No `modelOptions` reasoning.
- Non-catalog model and `effort === "none"` → send nothing (a non-reasoning custom model would reject reasoning fields).
- Non-catalog model, other efforts → manual wire fields:
  - `openai-chat`: `modelOptions = { reasoning_effort: effort === "max" ? "xhigh" : effort }`.
  - `openai-responses`: `modelOptions = { reasoning: { effort: effort === "max" ? "xhigh" : effort, summary: "auto" } }`.
  - `gemini`: `modelOptions = { thinkingConfig: { includeThoughts: true, thinkingLevel: { minimal: "MINIMAL", low: "LOW", medium: "MEDIUM", high: "HIGH", xhigh: "HIGH", max: "HIGH" }[effort] } }`.
  - `gemini-interactions`: `modelOptions.generation_config = { thinking_level: { minimal: "minimal", low: "low", medium: "medium", high: "high", xhigh: "high", max: "high" }[effort], thinking_summaries: "auto" }`.
  - `anthropic`: the adapter drops unknown `modelOptions` keys (`thinking` isn't allowed), so pass a `fetch` in the client config that, when `typeof init?.body === "string"`, parses the JSON body, sets `thinking = { type: "adaptive", display: "summarized" }` and `output_config = { ...body.output_config, effort: effort === "minimal" ? "low" : effort }`, re-stringifies, and calls `globalThis.fetch`; non-string bodies pass through untouched.

Gemini Interactions history (the adapter is stateful: a fresh interaction accepts exactly one user turn, later turns need `previous_interaction_id`):

- Let `last` = the last assistant message in `messages`. If `last.metadata?.aio?.interactionId` exists and `last.metadata.aio.providerId === provider.id` → set `modelOptions.previous_interaction_id` to it and pass all `messages` (the adapter sends only those after the last assistant turn).
- Else if `messages.length > 1` → replace `messages` with a single user message (same id as the new message): text = `"Conversation so far:\n\n" + prior messages as "User: …"/"Assistant: …" blocks (text parts joined) + "\n\n---\n\n" + new message text`.
- Else pass the single user message unchanged.

### Step 6 — Chat streaming and titles (backend)

**`routes/chat.ts`** — `send`:

```ts
send: base.input(type<{ conversationId: string; message: { id: string; text: string } }>())
  .handler(async function* ({ input, context, signal }) { … })
```

1. Load the conversation (`NOT_FOUND`); `modelId === null` → `BAD_REQUEST` "No model selected"; `loadTarget`; trimmed text empty → `BAD_REQUEST`.
2. `history = ` messages of the conversation (same query as `messages.list`); `userMessage: UIMessage = { id: input.message.id, role: "user", parts: [{ type: "text", content: text }], createdAt: new Date() }`; insert it with `onConflictDoNothing()` before calling the model, so it survives failures.
3. `const all = [...history, userMessage]`; `abortController = new AbortController()`; `signal?.addEventListener("abort", () => abortController.abort(), { once: true })` (oRPC forwards the client's abort, i.e. `ChatClient.stop()`, to `signal`).
4. `const options = createChatOptions(target, context.secrets, conversation.reasoningEffort, all)`; `const processor = new StreamProcessor({ initialMessages: all }); processor.prepareAssistantMessage();` (`StreamProcessor` from `@tanstack/ai`).
5. `try { for await (const chunk of chat({ ...options, threadId: conversation.id, abortController })) { processor.processChunk(chunk); if (chunk.type === "CUSTOM" && chunk.name === "gemini.interactionId") interactionId = (chunk.value as { interactionId: string }).interactionId; yield chunk; } } finally { … }`
6. `finally` (runs on completion, error, and client cancel): `processor.finalizeStream()`; new messages = `processor.getMessages()` whose id isn't in `all` and whose `parts.length > 0`; insert each with `createdAt: new Date()` and `metadata: { ...message.metadata, aio: { providerId, modelId, ...(interactionId && { interactionId }) } }`. Partial replies of a stopped run are kept.

**`conversations.generateTitle({ id })`** → `Conversation`:

- Return the row unchanged when: `title !== null`; settings `smallModelId` is null; or the conversation has no stored assistant message with text.
- Prompt: `systemPrompts: ["Write a short title for this conversation, in the language the user wrote in. At most 8 words, or 16 characters for Chinese or Japanese. No quotes and no trailing punctuation. Reply with the title only."]`; one user message `"User:\n" + firstUserText.slice(0, 2000) + "\n\nAssistant:\n" + firstAssistantText.slice(0, 2000)`.
- `const { text } = await chat({ ...createChatOptions(loadTarget(db, smallModelId), secrets, null, [prompt]), systemPrompts, threadId: crypto.randomUUID(), stream: false })`.
- Title = first non-empty line, trimmed, leading `#`/`*` and wrapping quotes (`"'“”「」`) stripped, sliced to 80 chars. Empty → return unchanged. Else update and return the row. Provider errors propagate as oRPC errors.

### Step 7 — Solid 2 chat binding (packages/frontend/src/chat.ts)

No `@tanstack/ai-solid`. Use vanilla `ChatClient` + `rpcStream` from `@tanstack/ai-client`.

```ts
const clients = new Map<string, ChatClient>(); // one per conversation; lives for the app session so runs continue in background tabs

export function chatClient(
  conversationId: string,
  initialMessages: UIMessage[],
  deps: { rpc: RPC; queryClient: QueryClient },
): ChatClient;
```

- Returns the cached client if present (ignores `initialMessages` then).
- Otherwise `new ChatClient({ threadId: conversationId, initialMessages, connection: rpcStream(async function* (messages, _data, signal) { … }), onFinish: () => void generateTitle(conversationId, deps) })`. The stream callback takes the last message (narrow with `"parts" in message`), joins its `text` parts, and `yield* await deps.rpc.chat.send.call({ conversationId, message: { id: last.id, text } }, { signal })`.
- `generateTitle`: if the cached conversation in `rpc.conversations.list.queryKey()` already has a non-null title, return; else `rpc.conversations.generateTitle.call({ id })`, then `setQueryData` replacing that conversation in the list. Catch and `console.warn` failures (a missing title is not an error state).

```ts
export function useChatSnapshot(client: () => ChatClient) {
  return createMemo(() => {
    const c = client();
    return from<ChatClientSnapshot>((next) => {
      next(c.getSnapshot());
      return c.subscribeSnapshot(() => next(c.getSnapshot()));
    });
  });
}
```

(`from` from `solid-js`; `subscribeSnapshot` does not fire initially, hence the first `next`.) Writes to the client happen only from event handlers (`sendMessage`, `stop`).

### Step 8 — Frontend data hooks (src/queries.ts)

Add, following the existing `useRPC()` + `setQueryData` pattern:

- `useProviders()`, `useSettings()`, `useMessages(conversationId: () => string)` (`queryOptions({ input: { conversationId: conversationId() } })`).
- `useUpdateConversation()` → onSuccess replaces the conversation in the list cache.
- `useCreateProvider()` (append), `useUpdateProvider()` (replace by id), `useRemoveProvider()`, `useCreateModel()` (append to its provider's `models`), `useRemoveModel()`, `useUpdateSettings()` (set settings cache).
- Remove mutations: `onSuccess: (_, input)` — compute removed model ids from the providers cache _before_ updating it (all models of the provider, or the single model), then: update providers cache; in the conversations cache set `modelId: null` where it is a removed id; in the settings cache set `smallModelId: null` if removed.

### Step 9 — Shared UI pieces (src/components)

- `icons.tsx`: add `ArrowUpIcon` (`arrow-up`), `SquareIcon` (`square`), `TrashIcon` (`trash-2`), `BrainIcon` (`brain`), `CheckIcon` (`check`) from `lucide-static/icons/*.svg?solid`; `OpenAIIcon` (`@lobehub/icons-static-svg/icons/openai.svg?solid`), `AnthropicIcon` (`anthropic.svg`), `GeminiIcon` (`gemini-color.svg`).
- New `src/providers.ts`: `providerKinds: Record<ProviderKind, { label: string; baseUrl: string; icon: Component }>` — labels are product names, not translated: `OpenAI Chat Completions` / `https://api.openai.com/v1` / OpenAIIcon; `OpenAI Responses` / same URL / OpenAIIcon; `Anthropic Messages` / `https://api.anthropic.com` / AnthropicIcon; `Google Gemini` / `https://generativelanguage.googleapis.com` / GeminiIcon; `Google Interactions` / same / GeminiIcon. Also `effortLabel(effort: ReasoningEffort): string` mapping to `m.effort_*()`.
- New `Markdown.tsx`: `<div class="markdown" innerHTML={renderHtml(props.text, options)} />` with module-level `const options = { extensions: [streamingMarkdownExtension()], frontmatter: false, headingIds: false }` (`renderHtml` from `@tanstack/markdown/html`, `streamingMarkdownExtension` from `@tanstack/markdown/extensions/streaming`; raw HTML stays escaped — never set `allowHtml`). Add a `.markdown` block to `src/index.css` (`@layer components`): paragraph/list/heading spacing, `ul` disc / `ol` decimal with `padding-inline-start`, `code` on `--color-muted` with small radius, `pre` scrollable on `--color-muted` with padding and rounded corners, tables with `--color-line` borders, links in `--color-accent`, blockquote with a `--color-line-strong` start border.
- New `ModelSelect.tsx`: props `{ value: string | null; onValueChange: (id: string | null) => void; placeholder: string; noneLabel?: string; class?: string }`. Reads `useProviders()`; Select (`@ui-sdk/solid/select`) with explicit `SelectGroup` + `SelectGroupLabel` (provider name) per provider that has models, `SelectItem value={model.id} label={model.name}` + `SelectItemIndicator` (CheckIcon). When `noneLabel` is given, a first item with value `"none"` maps to `null` both ways. When no provider has models, `SelectContent` shows `m.no_models()` instead. Render inside `<Loading>`.

### Step 10 — Settings dialog

`SettingsDialog.tsx`: `DialogContent` gets a fixed size (`w-[min(48rem,calc(100%-2rem))] h-[min(36rem,calc(100dvh-2rem))]`, flex column). Body = uncontrolled vertical `Tabs` (`defaultValue="general"`, `orientation="vertical"`) with tabs `m.settings_general()` and `m.settings_providers()`; both `TabsPanel`s are always mounted (no conditional mounting).

- General panel: existing Theme + Language fields, plus `Field` "`m.small_model()`" with `ModelSelect` (`noneLabel={m.small_model_none()}`, value from `useSettings()`, change → `useUpdateSettings().mutate({ smallModelId })`).
- Providers panel (new `ProvidersPanel.tsx`): two columns.
  - Left: plain `<button type="button">` list (not `Listbox` — a controlled ui-sdk value would lag one flush when a new provider is selected in the same update it appears), each with kind icon + name, `data-selected` styling for the selected one; below it an "`m.add_provider()`" button that selects `"new"`. Empty list shows `m.no_providers()`.
  - State: `const [selected, setSelected] = createSignal<string | "new" | null>(() => providers.data[0]?.id ?? "new")` (writable derived). `selectedProvider = createMemo(() => providers.data.find(p => p.id === selected()))`.
  - Right: a `<form>` with drafts as writable derived signals seeded from `selectedProvider()` (`name`, `kind` default `"openai-chat"`, `baseUrl ?? ""`, `apiKey` always `""`): Name `Input`; kind `Select` over `PROVIDER_KINDS` with `providerKinds[k].label`; Base URL `Input` with `placeholder={providerKinds[kind()].baseUrl}`; API key `PasswordInput` (+ `PasswordInputControl`, `PasswordInputToggle` labelled `m.show_api_key()`), placeholder `m.api_key_saved()` when `hasApiKey`. Submit → create (then `setSelected(created.id)`) or update (send `apiKey` only when non-empty). Pending disables the submit; failure shows `m.save_provider_failed()` as `FieldError`.
  - For a saved provider: delete button opens an `AlertDialog` (title `m.delete_provider_title({ name })`, description `m.delete_provider_description()`, confirm `m.delete()` with `data-variant="destructive"`) → remove, then `setSelected(first remaining id ?? "new")`. Below the form, a models section: heading `m.models()`; list of model names each with an icon button (`aria-label={m.remove_model({ model })}`, TrashIcon) → `useRemoveModel`; a small `<form>` with `Input` (placeholder `m.model_id()`) + submit `m.add_model()` → `useCreateModel`, clears the input on success, shows `m.add_model_failed()` on error.

### Step 11 — Conversation page and composer

Rewrite `routes/conversations.$conversationId.tsx` (keep `remountDeps`):

- `conversation = createMemo(() => conversations.data.find(c => c.id === params().conversationId))`; `<Loading>`: not found → existing `m.conversation_not_found()` centered text; else `<ChatView conversation={…} />` (new `components/ChatView.tsx`).
- `ChatView`: `messages = useMessages(() => props.conversation.id)`; `client = createMemo(() => chatClient(props.conversation.id, messages.data, { rpc: rpc(), queryClient }))` (get `rpc` like `useRPC()` in queries.ts, `queryClient` via `useQueryClient()`); `snapshot = useChatSnapshot(client)`.
- Layout: root `flex h-full flex-col`; scroll region `min-h-0 flex-1 overflow-y-auto` containing a `mx-auto w-full max-w-3xl px-6 py-6` column; composer below in the same max width.
- Messages: `<For each={snapshot().messages} keyed={false}>` (index-stable: messages only append, so DOM is reused while streaming); parts with `<For … keyed={false}>` too.
  - user: right-aligned bubble (`bg-muted rounded-2xl px-4 py-2 whitespace-pre-wrap wrap-break-word`), text parts joined.
  - assistant: `text` part → `<Markdown text=…>`; `thinking` part → `Collapsible` (closed by default) whose trigger reads `m.thinking()` while it is the last part of the last message and `snapshot().isLoading`, else `m.thoughts()`; panel shows the content in muted `whitespace-pre-wrap` text. Other part types are not rendered.
  - Empty conversation: existing `m.no_messages()` centered in the scroll region.
  - `snapshot().error` → a `text-danger` line `m.reply_failed({ error: error.message })` after the last message.
- Stick to bottom: keep `let pinned = true` updated in the scroll region's `onScroll` (`scrollHeight - scrollTop - clientHeight < 48`); `createEffect(() => snapshot().messages, () => { if (pinned) region.scrollTop = region.scrollHeight; })`. Sending sets `pinned = true`.
- Composer (`components/Composer.tsx`, props `{ conversation: Conversation; isLoading: boolean; onSend: (text: string) => void; onStop: () => void }`): rounded bordered box (`bg-surface border-line rounded-2xl`) containing:
  - `Textarea autoResize` (`@ui-sdk/solid/textarea`), borderless, `min-h-11 max-h-[40vh]`, `placeholder={m.message_placeholder()}`, draft signal via `value`/`onValueChange`. **Do not use `submitShortcut`**: ui-sdk's submit key handler ignores IME composition and would send mid-composition in Chinese. Instead `onKeyDown`: `Enter` without Shift/Alt/Ctrl/Meta and `!event.isComposing && event.keyCode !== 229` → `preventDefault()` and send.
  - Toolbar: `ModelSelect` (value `conversation.modelId`, `placeholder={m.select_model()}`, compact ghost trigger) → `useUpdateConversation().mutate({ id, modelId })`; effort `Menu` (`MenuTrigger` with BrainIcon + `effortLabel(conversation.reasoningEffort)`, `aria-label={m.reasoning_effort()}`; `MenuContent` with `MenuRadioGroup value={conversation.reasoningEffort} onValueChange` → `useUpdateConversation().mutate({ id, reasoningEffort })`, one `MenuRadioItem` + `MenuItemIndicator` per `REASONING_EFFORTS`); spacer; while `isLoading` a stop icon button (`SquareIcon`, `aria-label={m.stop()}`) calling `onStop`, otherwise a solid round send button (`ArrowUpIcon`, `aria-label={m.send()}`, `type="submit"`) disabled when the trimmed draft is empty or `conversation.modelId === null`.
  - Send = `onSend(trimmed)` then clear the draft. `ChatView.onSend` → `void client().sendMessage(text)`; `onStop` → `client().stop()`.

### Step 12 — Messages (en / zh)

Add to `messages/en.json` and `messages/zh.json` (zh via the `humanizer-zh` skill; these drafts are acceptable as-is):

| key                           | en                                                               | zh                                                       |
| ----------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------- |
| `settings_general`            | General                                                          | 通用                                                     |
| `settings_providers`          | Providers                                                        | 模型服务                                                 |
| `small_model`                 | Title model                                                      | 标题模型                                                 |
| `small_model_none`            | None                                                             | 不使用                                                   |
| `add_provider`                | Add provider                                                     | 添加服务                                                 |
| `no_providers`                | No providers yet                                                 | 还没有模型服务                                           |
| `provider_name`               | Name                                                             | 名称                                                     |
| `provider_kind`               | API                                                              | 接口类型                                                 |
| `base_url`                    | Base URL                                                         | 接口地址                                                 |
| `api_key`                     | API key                                                          | API 密钥                                                 |
| `api_key_saved`               | Saved. Leave empty to keep it                                    | 已保存，留空不修改                                       |
| `show_api_key`                | Show API key                                                     | 显示密钥                                                 |
| `save`                        | Save                                                             | 保存                                                     |
| `delete`                      | Delete                                                           | 删除                                                     |
| `delete_provider_title`       | Delete {name}?                                                   | 删除“{name}”？                                           |
| `delete_provider_description` | Its models are deleted too. Chats using them need another model. | 它的模型也会一起删除，用到这些模型的对话需要重新选模型。 |
| `save_provider_failed`        | Couldn't save. Check the fields and try again.                   | 没有保存成功，检查一下再试                               |
| `models`                      | Models                                                           | 模型                                                     |
| `model_id`                    | Model ID                                                         | 模型 ID                                                  |
| `add_model`                   | Add                                                              | 添加                                                     |
| `remove_model`                | Remove {model}                                                   | 移除 {model}                                             |
| `add_model_failed`            | Couldn't add the model. It may already exist.                    | 模型没有添加成功，可能已经有了                           |
| `select_model`                | Choose a model                                                   | 选择模型                                                 |
| `no_models`                   | Add a model in Settings first                                    | 先去设置里添加模型                                       |
| `reasoning_effort`            | Reasoning effort                                                 | 推理强度                                                 |
| `effort_none` … `effort_max`  | Off, Minimal, Low, Medium, High, Extra high, Max                 | 关闭、最低、低、中、高、很高、最高                       |
| `message_placeholder`         | Send a message                                                   | 发条消息                                                 |
| `send`                        | Send                                                             | 发送                                                     |
| `stop`                        | Stop                                                             | 停止                                                     |
| `thinking`                    | Thinking…                                                        | 思考中…                                                  |
| `thoughts`                    | Thoughts                                                         | 思考过程                                                 |
| `reply_failed`                | Reply failed: {error}                                            | 回复出错：{error}                                        |

## Critical files & anchors

- `packages/app/src/main.ts` — `setPath` before `whenReady`; replace `handler.upgrade(port)` with `backend.upgrade(port)`.
- `packages/backend/src/db/index.ts` — migrations inlined via `import.meta.glob(... ?raw)` + `readMigrationsFromRecord` + `migrateSync(…, db._.session)`; the bundled `dist/main.js` has no migrations folder.
- `packages/backend/src/ai.ts` — catalog check decides `chat({ reasoning })` vs manual wire fields; Anthropic needs the `fetch` body patch (adapter filters `modelOptions`; `mapCommonOptionsToAnthropic` is `private`, so don't subclass).
- `packages/backend/src/routes/chat.ts` — persistence lives in the generator's `finally` so stop/error keep partial replies.
- `packages/frontend/src/chat.ts` — module-level client cache (background runs) + `from()` snapshot bridge.

## Verification

All from the repo root unless noted.

1. `vp install`, then `vpr -C packages/backend generate --name init` → a `packages/backend/drizzle/<ts>_init/migration.sql` creating the six tables.
2. `vp check` → passes (format, lint, types).
3. `vp build` with cwd `packages/app` → succeeds; `packages/app/dist/` contains the migration SQL string (grep for `CREATE TABLE \`messages\``) and no `drizzle/` folder is needed at runtime.
4. Fake OpenAI-compatible server (throwaway script, delete afterwards): Node `http` server on `127.0.0.1:8787` answering `POST /v1/chat/completions` with SSE (`data: {"choices":[{"delta":{"content":"Hello"}}]}` … `data: [DONE]`), logging each request body. Launch the app (`vp dev`, or `npx electron . --remote-debugging-port=9222` in `packages/app` after building, and drive it over CDP with the browser tool).
   - Settings → Providers: add `Fake` / `OpenAI Chat Completions` / `http://127.0.0.1:8787/v1` / key `sk-test`; add model `fake-model`. Reopen Settings → still there, key placeholder shows `m.api_key_saved()`.
   - General → Title model = `fake-model`.
   - New chat → pick `fake-model`, effort `High`, send "hi" → reply "Hello…" streams and renders; logged body has `"model":"fake-model"` and `"reasoning_effort":"high"`. Set effort `Off`, send again → body has no `reasoning_effort`. Set `Max` → `"reasoning_effort":"xhigh"`.
   - After the first reply the sidebar/tab title changes from "New chat" to the fake reply text (title request is a second `chat/completions` call without `reasoning_effort`).
   - Type Chinese with an IME and press Enter to commit a candidate → nothing is sent.
   - Start a reply whose server delays chunks (e.g. 300 ms each), switch to another tab and back → the reply kept streaming; press Stop mid-reply → streaming stops and, after restarting the app, the partial reply is still in the conversation.
   - Quit and relaunch → providers, models, settings, conversations, messages, model/effort per conversation all persist; a new chat preselects the last model and effort.
5. Data location: on macOS/Linux with no XDG vars, `~/.local/share/aio-ai/aio-ai.db` exists (inspect with the `read` tool's SQLite support: tables + `__drizzle_migrations` row; `providers.api_key` is a non-plaintext blob), Chromium data under `~/.config/aio-ai` and `~/.cache/aio-ai`. With `XDG_DATA_HOME=/tmp/xdg-data vp dev` the DB appears at `/tmp/xdg-data/aio-ai/aio-ai.db`.
6. Delete the provider → its models disappear from both pickers, the chat's model picker shows the placeholder and Send is disabled, Title model resets to None — all without reload.
7. If real keys are available in the environment, repeat one send per kind (Responses, Anthropic, Gemini, Interactions — the latter twice in one chat to exercise `previous_interaction_id`). Report any kind not exercised.

## Assumptions & contingencies

- Electron's `sessionData` holds localStorage as well as the HTTP cache, so moving it to the cache dir (user's choice) means clearing `~/.cache/aio-ai` resets UI prefs (theme, layout, open tabs). Keep as chosen.
- Title model unset → no title is generated (conversation stays "New chat").
- Non-catalog models with effort `none` send no reasoning fields; a non-reasoning custom model with any other effort may get a provider 400 — the error is shown inline and the user can set effort to Off.
- If the frontend's `UIMessage` (from `@tanstack/ai-client`) does not accept the backend's `messages.list` result as `initialMessages`, map each row to `{ id, role, parts, createdAt, metadata }` explicitly in `chatClient` instead of casting.
- If `vp build` fails to bundle a provider SDK into `dist/main.js`, stop and report the error; do not mark packages external (packaged apps ship only `dist/`).
