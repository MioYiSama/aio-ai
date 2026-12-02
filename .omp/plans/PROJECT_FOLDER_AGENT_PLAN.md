# Project folders + local agent tools + tool-call cards

## Context
The "+" in the sidebar's Projects section should open the system folder picker and add that local folder as a project. Conversations in a project run as an agent in that folder with four local tools: `read`, `write`, `edit`, `bash`. They also keep the existing DeepSeek-backed `search`/`fetch` web tools, which are already wired in `packages/backend/src/web-tools.ts` and stay unchanged (enabled only when a DeepSeek key is saved in Settings). Every tool call, web tools included, renders as a polished card in the chat.

User decisions (fixed):
- Tools run automatically, with no approval step. `read`/`write`/`edit` are confined to the project folder; `bash` runs with the folder as its cwd.
- Existing projects, which have no folder, are **deleted by the migration together with their conversations and messages**.
- Web search/fetch reuse the existing DeepSeek tools as-is.

## Approach

### 1. Schema + migration (backend)
- `packages/backend/src/db/schema.ts` `projects`: add `path: text().notNull()` and a table callback `(t) => [uniqueIndex("projects_path_unique").on(t.path)]`, following the `models` pattern.
- Generate the migration from `packages/backend`: `pnpm exec drizzle-kit generate --output json --name project_folders`. If drizzle-kit returns `missing_hints` / `confirm_data_loss` for `projects`, confirm it, because deleting those rows is intended (see `.agents/skills/drizzle/hints.md`).
- Then **prepend** these statements to the new `drizzle/<timestamp>_project_folders/migration.sql`, so legacy rows are gone before any table rebuild. They are explicit and don't depend on FK cascade state:
  ```sql
  DELETE FROM `messages` WHERE `conversation_id` IN (SELECT `id` FROM `conversations` WHERE `project_id` IS NOT NULL);--> statement-breakpoint
  DELETE FROM `conversations` WHERE `project_id` IS NOT NULL;--> statement-breakpoint
  DELETE FROM `projects`;--> statement-breakpoint
  ```
  Leave `snapshot.json` as generated.
- `packages/backend/src/db/index.test.ts`: the cascade test inserts `projects.values({ name: "Work" })`. Change it to `{ name: "Work", path: "/tmp/work" }`.

### 2. Folder picker injected into the backend context
- `packages/backend/src/context.ts`: add `pickDirectory(): Promise<string | null>;` to `Context`.
- `packages/backend/src/index.ts`: change `createBackend(options: { databasePath: string; secrets: Secrets; pickDirectory: Context["pickDirectory"] })`, and build `context = { db, secrets: options.secrets, pickDirectory: options.pickDirectory }`.
- `packages/app/src/main.ts`: import `dialog` from `electron` and pass:
  ```ts
  pickDirectory: async () => {
    const options: Electron.OpenDialogOptions = { properties: ["openDirectory", "createDirectory"] };
    const result = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  },
  ```
  `mainWindow` is the existing module-level `let`.
- `packages/backend/src/routes/projects.ts`: delete `createInput` and replace `create` with an input-less handler:
  ```ts
  create: base.handler(async ({ context: { db, pickDirectory } }) => {
    const picked = await pickDirectory();
    if (picked === null) return null;
    const path = await realpath(picked);           // node:fs/promises
    const existing = db.select().from(projects).where(eq(projects.path, path)).get();
    if (existing) return existing;                   // same folder twice → same project
    return db.insert(projects).values({ name: basename(path) || path, path }).returning().get();
  }),
  ```
  If `nonEmptyText` is no longer used in that file, drop its import.
- `packages/backend/src/routes/routes.test.ts`: `makeContext` returns `{ db, secrets, pickDirectory: async () => null }`. Line ~161 `call(projectsRouter.create, { name: "P1" }, …)` becomes: set `context.pickDirectory = async () => dir` (with `dir = mkdtempSync(join(tmpdir(), "aio-proj-"))`, removed in `finally`), then `call(projectsRouter.create, undefined, { context })` with a non-null assertion. Add one test: canceling returns `null`; picking the same dir twice returns the same `id`, with `path === realpathSync(dir)` and `name === basename(realpathSync(dir))`, and `projects.list` has length 1.

### 3. Workspace tools (new `packages/backend/src/workspace-tools.ts`)
There's no equivalent in the codebase. Mirror the `web-tools.ts` style: module-level `toolDefinition({ name, description, inputSchema: <raw JSON Schema> })` plus `.server(async (input, context) => …)`. Validate `input` with **valibot** `v.parse` (already a dependency). Use `v.nullish` for optional fields, because some providers send `null`.

Exports:
- `createWorkspaceTools(root: string)` returns `[read, write, edit, bash]` server tools bound to `root`. `root` is the stored realpath.
- `workspaceSystemPrompt(root: string): string` returns:
  `You are working in the local folder ${root} on ${os}. Use the read, write, edit and bash tools to inspect and change files there. Relative paths resolve against this folder; read, write and edit cannot reach outside it. bash runs ${shell.name} with this folder as its working directory. Read a file before editing it, and keep changes to what the user asks for.`
  Here `os` maps `process.platform`: `darwin`→`macOS`, `win32`→`Windows`, `linux`→`Linux`, anything else → the raw value.

Path confinement, `resolveInside(root, input): Promise<string>`:
1. `target = path.resolve(root, input)`; `rel = path.relative(root, target)`. Reject if `rel === ".."`, if `rel.startsWith(".." + path.sep)`, or if `path.isAbsolute(rel)`. Error: `Path is outside the project folder: ${input}`. The root itself (`rel === ""`) is allowed.
2. Symlink check: walk up from `target` until `fs.realpath` succeeds. On `ENOENT`, go to `path.dirname`; rethrow any other error. Apply the same inside-check to that realpath against `root`, with the same error.
3. Return `target`.

Tool names, input schemas, and behavior:
- **read** `{ path: string, offset?: integer ≥1, limit?: integer 1–2000 }`. Description says each output line is `<number><TAB><text>` and that number and TAB are not part of the file.
  - `stat`. If it's a directory: `readdir({ withFileTypes: true })`, directories first (with a `/` suffix), then files, each group sorted with `localeCompare`, one per line, capped at 1000 entries plus `\n(… N more entries)`. An empty directory returns `(empty directory)`.
  - A file over 10 MiB throws `File is larger than 10 MB; use bash to read part of it`. A NUL byte in the first 8000 bytes throws `Binary file; use bash to inspect it`.
  - Decode as UTF-8 and split on `/\r?\n/`. Drop one final empty element when the file ends with a newline. An empty file returns `(empty file)`.
  - `start = offset ?? 1`. If `start > total`, throw `offset ${start} is past the end of the file (${total} lines)`. `end = min(total, start + (limit ?? 2000) - 1)`.
  - Each line is `${n}\t${text}`, unpadded. Lines over 2000 chars are cut to 2000 and get `…` appended. Join with `\n`.
  - If `end < total`, append `\n\n(Showing lines ${start}-${end} of ${total}. Use offset ${end + 1} to continue.)`. **The frontend parses this exact format (step 6).**
  - Returns that **string**. TanStack sends string results raw.
- **write** `{ path: string, content: string }`: `mkdir(dirname, { recursive: true })`, then `writeFile(target, content, "utf8")`. Returns `{ path: <relative to root, "/"-separated>, bytes: Buffer.byteLength(content) }`.
- **edit** `{ path: string, oldString: string (min 1), newString: string, replaceAll?: boolean }`:
  - If `oldString === newString`, throw `oldString and newString are identical`.
  - Read the file as UTF-8 and count occurrences with `split(oldString).length - 1`. If that's 0 and the file contains `\r\n`, retry with both strings converted from `\n` to `\r\n`.
  - 0 matches: throw `oldString was not found in the file`. More than 1 without `replaceAll`: throw `oldString matches ${n} places; include more surrounding text or set replaceAll`.
  - Replace with `split(old).join(new)`, never `String.replace` (it has `$` pitfalls). Write the file back. Returns `{ path: <relative>, replacements: n }`.
- **bash** `{ command: string (min 1), timeout?: integer seconds 1–600, default 120 }`.
  - Shell, as a module constant: on win32 `{ file: "powershell.exe", args: ["-NoLogo","-NoProfile","-NonInteractive","-Command"], name: "PowerShell" }`. Otherwise `{ file: process.env.SHELL || "/bin/sh", args: ["-lc"], name: path.basename(process.env.SHELL || "sh") }`. The login shell restores the user's PATH, which GUI-launched apps lack.
  - Description names the shell, says stdin is closed so interactive commands fail, says not to start servers or background processes, and states the timeout and truncation limits.
  - `spawn(shell.file, [...shell.args, command], { cwd: root, env: process.env, stdio: ["ignore","pipe","pipe"], detached: process.platform !== "win32", windowsHide: true })`. Call `setEncoding("utf8")` on stdout and stderr, and send both to one `append`, in arrival order.
  - Bounded output: `head` keeps the first 10,000 chars, `tail` the rolling last 20,000, and `omitted` counts what was dropped. Final output is `omitted ? \`${head}\n\n… ${omitted} characters omitted …\n\n${tail}\` : head + tail`, passed through `stripVTControlCharacters` (node:util).
  - Kill tree: on POSIX `process.kill(-child.pid, "SIGKILL")`; on win32 `spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true })`. Wrap both in try/catch, since the process may already be gone. Fire it on timeout (sets `timedOut = true`) and on `context?.abortSignal` abort.
  - Finish on `"close"`, or 50 ms after `"exit"` so that background children holding the pipes can't hang the call. Make finishing idempotent: clear the timer, remove the abort listener, destroy both streams.
  - Abort rejects with `Error("Command was cancelled")`. Spawn `"error"` rejects with that error. Otherwise resolve `{ exitCode: number | null, timedOut: boolean, output: string }`.

### 4. Wire tools into chat (`packages/backend/src/routes/chat.ts`)
- After loading `conversation`: `const project = conversation.projectId ? db.select().from(projects).where(eq(projects.id, conversation.projectId)).get() : undefined;`.
- Rename the existing local `tools` (DeepSeek) to `webTools`, keeping its logic. Then:
  `const tools: AnyServerTool[] = [...(project ? createWorkspaceTools(project.path) : []), ...(webTools ?? [])];` and `const hasTools = tools.length > 0;`.
  `AnyServerTool` comes from `@tanstack/ai`. If it isn't assignable to `chat`'s `tools`, type it `NonNullable<Parameters<typeof chat>[0]["tools"]>` instead.
- In the `chat({...})` call: `tools: hasTools ? tools : undefined`. In the `middleware:` expression, replace the `tools &&` guard with `hasTools &&`. Add `...(project ? { systemPrompts: [workspaceSystemPrompt(project.path)], agentLoopStrategy: combineStrategies([maxIterations(100), untilFinishReason(["length"])]) } : {})`. All three helpers are exported from `@tanstack/ai`. The default is `maxIterations(5)`, which is too small for agent work.

### 5. Frontend: "+" adds a folder
- Delete `packages/frontend/src/components/NewProjectDialog.tsx`.
- `packages/frontend/src/lib/queries.ts` `useCreateProject`: change `onSuccess` to `(project) => { if (project) queryClient.setQueryData(rpc().projects.list.queryKey(), (list) => list && (list.some((p) => p.id === project.id) ? list : [...list, project])); }`. Then return a function, in the same shape as `useCreateConversation`'s returned function:
  ```ts
  return () => {
    if (mutation.isPending) return;
    void mutation.mutate(undefined).catch((error) => console.error("Couldn't add project folder", error));
  };
  ```
  It returns `void` so the ui-sdk Button never holds the cache write.
- `packages/frontend/src/components/Sidebar.tsx`: `const addProject = useCreateProject();`. Replace `action={<NewProjectDialog />}` with `<Button aria-label={m.add_project_folder()} class={iconButton} onClick={() => addProject()}><PlusIcon class="size-4 shrink-0" /></Button>`, and remove the import.

### 6. Frontend: tool-call cards (all six tools)
**New `packages/frontend/src/lib/tool-calls.ts`** (pure helpers):
- `export const TOOL_NAMES = new Set(["read","write","edit","bash","search","fetch"])`.
- `toolInput(part: ToolCallPart): Record<string, unknown> | undefined`. Uses `part.input` if it's a plain object; otherwise `JSON.parse(part.arguments)` in a try, returning it only if it's a plain object. `undefined` while streaming.
- `toolResult(message: UIMessage, part: ToolCallPart): { output: unknown; error: string | undefined }`:
  - Start with `part.output`. If that's `undefined`, use the `tool-result` part in `message.parts` with `toolCallId === part.id`: its `content` goes through `JSON.parse` when it's a string, falling back to the raw string.
  - `error` is set when `part.state === "error"`, when the tool-result has `state === "error"` (then use its `error` field), or when the output is an object with a string `error`. Use that string, or `""` if there is none.
  - Types `ToolCallPart` and `UIMessage` come from `@tanstack/ai-client`.
- `parseReadOutput(text: string): { startLine: number; endLine: number; code: string } | null`:
  - First strip a trailer matching `/\n\n\(Showing lines \d+-\d+ of \d+\. Use offset \d+ to continue\.\)$/`.
  - Each remaining line must match `/^(\d+)\t(.*)$/s`, with consecutive numbers. Return null otherwise, which covers directory listings and `(empty file)`.
  - `code` is the text parts joined with `\n`.
- `fileLanguage(path: string): string`: lowercased basename (split on `/` and `\`). Returns the part after the last `.` if there is one, else the whole basename (`Dockerfile` → `dockerfile`).
- `countLines(text: string): number`: `""` → 0. A trailing `\n` is not counted.

**New `packages/frontend/src/components/ToolCall.tsx`**, exporting `ToolCall(props: { part: ToolCallPart; message: UIMessage; running: boolean })`.

Card:
```tsx
<Collapsible class="group/tool border-line bg-surface overflow-hidden rounded-xl border text-[0.8125rem]">
```
It has the same surface as `CodeBlock`. The header row is `flex h-9 w-full min-w-0 items-center gap-2 px-3`:
- **Icon**, `size-4 shrink-0`:
  - read/write/edit: `<img src={describeCodeLanguage(fileLanguage(path)).icon} alt="">`. Call `ensureCodeLanguageAssets(lang)` in a `createEffect(() => lang, …)`, as `CodeBlock` does. These are vscode-icons file-type icons.
  - bash: `SquareTerminalIcon`. search: `SearchIcon`. fetch: `GlobeIcon`. All `text-fg-muted`.
- **Verb**, `text-fg-muted shrink-0`: `m.tool_read/tool_write/tool_edit/tool_bash/tool_search/tool_fetch()`.
- **Target**, `text-fg min-w-0 flex-1 truncate font-mono text-xs` with `title={full}`:
  - read/write/edit: `path`.
  - bash: first line of `command`.
  - search: `query`.
  - fetch: `url` without `^https?://`.
  - Empty while input streams.
- **Meta**, `shrink-0 text-xs tabular-nums`; first match wins:
  1. running: `<LoaderCircleIcon class="size-3.5 animate-spin text-fg-muted" />` + `<span class="sr-only">{m.tool_running()}</span>`.
  2. error: `text-danger` `m.tool_failed()`.
  3. read parsed: `text-fg-muted` `m.tool_lines({ start, end })`.
  4. write: `text-success` `+{countLines(content)}`.
  5. edit: `text-success` `+{countLines(newString)}` followed by `text-danger` `−{countLines(oldString)}`.
  6. bash: if `timedOut`, `text-warning` `m.tool_timed_out()`; else if `exitCode !== 0`, `text-danger` `m.tool_exit_code({ code: String(exitCode ?? "?") })`.
  7. search: `text-fg-muted` `m.tool_results({ count })`.
- **Chevron** (`ChevronDownIcon size-3.5 text-fg-muted transition-transform group-data-closed/tool:-rotate-90`): only when there's a body.

When a body exists, the header is a `CollapsibleTrigger` with the header classes plus `min-h-0 justify-start rounded-none border-0 bg-transparent font-normal shadow-none transition-colors hover:bg-muted`. Without a body, render the same header content in a plain `<div>`, so no empty toggle appears. The panel is `<CollapsiblePanel class={collapsiblePanel}><div class="border-line max-h-80 overflow-auto border-t">{body}</div></CollapsiblePanel>`, closed by default.

Body, by priority:
- **Error** (any tool): `<p class="text-danger px-3 py-2 text-xs whitespace-pre-wrap wrap-break-word">{error}</p>`. No body if the error is `""`.
- **read**: parsed gives `<CodeLines code lang={fileLanguage(path)} startLine={startLine} />`. A string that doesn't parse gives `<pre class="text-fg-muted px-3 py-2 font-mono text-xs whitespace-pre">`.
- **write**: `<CodeLines code={content} lang startLine={1} />` once `content` is a string.
- **edit**: a diff with no highlighting. The container is `min-w-fit py-2 font-mono text-xs leading-relaxed`. Each `oldString` line is a row `bg-danger-soft px-3 whitespace-pre`, prefixed by a `text-danger` gutter `− `. Then each `newString` line is a row `bg-success-soft …` with a `text-success` gutter `+ `.
- **bash**: `<pre class="px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre">`, with `<span class="text-fg">$ {command}</span>`, then when the output is non-empty, `\n` + `<span class="text-fg-muted">{output}</span>`. It shows the command alone while running.
- **search**: if there are results, `<ul class="divide-line divide-y">`. Each `<li class="min-w-0 px-3 py-2">` holds:
  - `<a href={url} target="_blank" rel="noreferrer" class="text-fg block truncate font-medium hover:underline">{title}</a>`. Electron's existing `setWindowOpenHandler` opens it in the OS browser.
  - `<p class="text-fg-muted truncate text-xs">{hostname}{date ? " · " + date : ""}</p>`.
  - `<p class="text-fg-muted line-clamp-2 text-xs wrap-break-word">{summary}</p>`.
- **fetch**: `<div class="px-3 py-2"><Markdown text={content} class="text-[0.8125rem]" /></div>` when `content` is a string. `Markdown` already escapes raw HTML.

Private `CodeLines(props: { code: string; lang: string; startLine: number })` in the same file:
- `createEffect(() => props.lang, (l) => ensureCodeLanguageAssets(l))`.
- An html memo exactly like `CodeBlock`'s `block` memo, which uses `highlighter()`, `normalizeLanguage(resolveLanguageKey(lang) || lang)`, and `renderCodeBlockData({ code, lang, lineNumbers: true })`.
- Render `<div class="markdown"><div class="code-block tool-code" style={{ "--line-digits": String(props.startLine + countLines(props.code)).length, "counter-reset": \`tool-line ${props.startLine - 1}\` }} innerHTML={html()} /></div>`. The `.markdown` wrapper is needed because all highlight colors and `.code-block` rules are scoped under `.markdown` in `index.css`.

`packages/frontend/src/index.css`, inside the `.markdown { … }` block next to the `.code-block .th-line::before` rules, so read output shows real file line numbers:
```css
& .tool-code .th-line { counter-increment: tool-line; }
& .tool-code .th-line::before { content: counter(tool-line); }
```

`packages/frontend/src/components/icons.tsx`: add `SquareTerminalIcon` (`square-terminal.svg`), `SearchIcon` (`search.svg`), `GlobeIcon` (`globe.svg`), and `LoaderCircleIcon` (`loader-circle.svg`), keeping the alphabetical order. All four exist in lucide-static.

`packages/frontend/src/components/ChatView.tsx`:
- The parts filter becomes `part.type === "text" || part.type === "thinking" || (part.type === "tool-call" && TOOL_NAMES.has(part.name))`.
- Replace the whole `<Match when={webTool()}>…</Match>` branch with:
  ```tsx
  <Match when={webTool()}>{(call) => <ToolCall part={call()} message={message()} running={call().state !== "complete" && call().state !== "error" && snapshot().isLoading && isLatestMessage()} />}</Match>
  ```
  Rename `webTool` to `toolCall`.

### 7. Messages (`packages/frontend/messages/en.json` and `zh.json`)
Remove: `new_project`, `project_name`, `create`, `create_project_failed`, `web_tool_search`, `web_tool_fetch`, `web_tool_running`, `web_tool_failed`. Keep `cancel`, which `ProviderForm` uses.

Add (en / zh):

| key | en | zh |
|---|---|---|
| add_project_folder | Add folder | 添加文件夹 |
| tool_read | Read | 读取 |
| tool_write | Write | 写入 |
| tool_edit | Edit | 编辑 |
| tool_bash | Run | 运行 |
| tool_search | Search | 搜索 |
| tool_fetch | Open | 打开 |
| tool_running | Running | 进行中 |
| tool_failed | Failed | 失败 |
| tool_lines | Lines {start}–{end} | 第 {start}–{end} 行 |
| tool_exit_code | Exit {code} | 退出码 {code} |
| tool_timed_out | Timed out | 超时 |
| tool_results | Results: {count} | {count} 条结果 |

## Critical files & anchors
- `packages/backend/src/routes/chat.ts`: the `tools` / `middleware: tools && (…)` block and the `chat({...})` call. Tool assembly, system prompt and loop strategy go here.
- `packages/backend/src/web-tools.ts`: style template for `toolDefinition(...).server(...)`. Leave this file unmodified.
- `packages/frontend/src/components/CodeBlock.tsx`: the highlight memo and asset effect to copy into `CodeLines`.
- `packages/frontend/src/index.css`: the `.markdown` block (`& .code-block .th-line::before`, ~line 283) where the counter rules go.
- `packages/frontend/src/components/ChatView.tsx`: the assistant-parts `For`/`Switch` (~lines 72–140).

## Verification
Run from the repo root (`/Users/mioyi/Documents/Code/Web/aio-ai`).
1. `vp build` to regenerate `packages/frontend/src/paraglide` from the new messages, then `vp check`. Both must be clean.
2. New `packages/backend/src/workspace-tools.test.ts`, built on a `mkdtempSync` + `realpathSync` temp root removed in `afterEach`. Call tools through `tool.execute!(input)`, like `web-tools.test.ts`. Expected:
   - `read({ path: "../x" })` and `read({ path: "/etc/hosts" })` reject with "outside the project folder".
   - A symlink `link → <other temp dir>`, then `write({ path: "link/a.txt", content: "x" })`, rejects (skip on win32).
   - `write({ path: "a/b/c.txt", content: "1\n2\n3\n" })` creates nested dirs and returns `{ path: "a/b/c.txt", bytes: 6 }`.
   - `read({ path: "a/b/c.txt", offset: 2, limit: 1 })` returns exactly `"2\t2\n\n(Showing lines 2-2 of 3. Use offset 3 to continue.)"`.
   - `read({ path: "a" })` returns `"b/"`.
   - `edit`: with `oldString` "x" on content "x x" without `replaceAll`, it rejects mentioning `2 places`. With `replaceAll: true` it returns `replacements: 2`. A missing string rejects with "not found". A CRLF file edited with an LF `oldString` succeeds.
   - `bash({ command: "pwd" })`: `output.trim() === root`, `exitCode === 0`. `bash({ command: "echo err >&2; exit 3" })`: `exitCode 3`, output contains `err`. `bash({ command: "sleep 5", timeout: 1 })` resolves in under 3 s with `timedOut: true`. The bash cases use `it.skipIf(process.platform === "win32")`.
3. New `packages/frontend/src/lib/tool-calls.test.ts`:
   - `parseReadOutput` of the read string above gives `{ startLine: 2, endLine: 2, code: "2" }`. Parsing `"b/"` and `"(empty file)"` gives `null`.
   - `toolResult` falls back to a `tool-result` part's JSON content.
   - `fileLanguage("src/A.TS") === "ts"` and `fileLanguage("Dockerfile") === "dockerfile"`.
4. Run the affected tests: `vp test run packages/backend/src/workspace-tools.test.ts packages/backend/src/routes/routes.test.ts packages/backend/src/db/index.test.ts packages/frontend/src/lib/tool-calls.test.ts`. All pass.
5. Check the migration on legacy data with the sqlite3 CLI, against a throwaway DB in `/tmp`:
   - `cat` the three pre-existing `drizzle/*/migration.sql` files in order into `/tmp/m.db`.
   - Insert one project (`id 'p', name 'x', created_at 0`), one conversation with `project_id 'p'`, one conversation with `NULL`, and one message in each.
   - Run `PRAGMA foreign_keys=ON;` and then the new `migration.sql`.
   - Expect: `projects` has 0 rows, the project conversation and its message are gone, the root conversation and its message remain, and `PRAGMA index_list('projects')` lists `projects_path_unique`.
6. Manual UI check: `vp dev`, then in the Electron window:
   - The Projects "+" opens the native folder picker, and canceling does nothing.
   - Picking a folder adds a project named after it, and picking it again adds nothing.
   - In a new conversation in that project, ask "list the files here, then create hello.txt containing hi and change hi to hello". Expect bash/read/write/edit cards with file-type icons, `+N`/`−N` meta, an expandable diff, and a highlighted read with correct line numbers.
   - `hello.txt` exists on disk.
   - With a DeepSeek key set, a search card lists result links, and a fetch card shows the page.
   - Long paths and commands truncate in the header, and long output scrolls inside the card.
   - The native dialog needs a human; if the implementer can't drive it, report this step as not run.
