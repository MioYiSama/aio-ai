// Drives the Tailwind CSS language server over stdio. The lint rules run synchronously, so the
// main thread blocks on `signal` while this worker talks to the server asynchronously.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { workerData, type MessagePort } from "node:worker_threads";

import type { Fix, Location } from "@oxlint/plugins";

export interface WorkerData {
  port: MessagePort;
  signal: Int32Array;
  root: string;
  /** Diagnostic codes to enable. */
  codes: string[];
  /** The `tailwindCSS` section of the language server settings. */
  settings: Record<string, unknown>;
}

export interface Request {
  uri: string;
  languageId: string;
  text: string;
}

export type Response = { problems: Problem[] } | { error: string };

export interface Problem {
  code: string;
  message: string;
  loc: Location;
  actions: { title: string; fixes: Fix[] }[];
}

interface Position {
  line: number;
  character: number;
}

interface Range {
  start: Position;
  end: Position;
}

interface Diagnostic {
  code: string;
  message: string;
  range: Range;
}

interface CodeAction {
  title: string;
  edit: { changes: Record<string, { range: Range; newText: string }[]> };
}

interface Message {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { message: string };
}

const { port, signal, root, codes, settings } = workerData as WorkerData;

const server = spawn(
  process.execPath,
  [
    createRequire(import.meta.url).resolve(
      "@tailwindcss/language-server/bin/tailwindcss-language-server",
    ),
    "--stdio",
  ],
  { stdio: ["pipe", "pipe", "ignore"] },
);

let nextId = 0;
// Messages come from the language server, so their shapes follow the LSP specification.
const pending = new Map<
  number,
  { resolve: (result: unknown) => void; reject: (error: Error) => void }
>();
const waiters = new Set<{
  method: string;
  test: (params: unknown) => boolean;
  resolve: (params: unknown) => void;
}>();
let exited: Error | undefined;

server.on("exit", (code, sig) => {
  exited = new Error(`Tailwind CSS language server exited (${sig ?? `code ${code}`})`);
  for (const { reject } of pending.values()) reject(exited);
  pending.clear();
});

function write(message: Message) {
  const body = JSON.stringify({ jsonrpc: "2.0", ...message });
  server.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
}

function request<T>(method: string, params: unknown): Promise<T> {
  if (exited) return Promise.reject(exited);
  const id = nextId++;
  write({ id, method, params });
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  pending.set(id, { resolve: resolve as (result: unknown) => void, reject });
  return promise;
}

function notification<T>(method: string, test: (params: T) => boolean = () => true): Promise<T> {
  const { promise, resolve } = Promise.withResolvers<T>();
  waiters.add({
    method,
    test: test as (params: unknown) => boolean,
    resolve: resolve as (params: unknown) => void,
  });
  return promise;
}

function handle(message: Message) {
  if (message.method === undefined) {
    const callbacks = pending.get(message.id!)!;
    pending.delete(message.id!);
    if (message.error) callbacks.reject(new Error(message.error.message));
    else callbacks.resolve(message.result);
  } else if (message.id !== undefined) {
    write({
      id: message.id,
      result:
        message.method === "workspace/configuration"
          ? (message.params as { items: { section?: string }[] }).items.map(({ section }) =>
              section === "tailwindCSS" ? configuration : null,
            )
          : null,
    });
  } else {
    for (const waiter of waiters) {
      if (waiter.method === message.method && waiter.test(message.params)) {
        waiters.delete(waiter);
        waiter.resolve(message.params);
      }
    }
  }
}

let buffer: Buffer = Buffer.alloc(0);
server.stdout.on("data", (chunk: Buffer) => {
  buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) return;
    const length = Number(
      /Content-Length: (\d+)/i.exec(buffer.toString("ascii", 0, headerEnd))![1],
    );
    const bodyStart = headerEnd + 4;
    if (buffer.length < bodyStart + length) return;
    const body = buffer.toString("utf8", bodyStart, bodyStart + length);
    buffer = buffer.subarray(bodyStart + length);
    handle(JSON.parse(body));
  }
});

const configuration = {
  ...settings,
  validate: true,
  lint: Object.fromEntries(codes.map((code) => [code, "warning"])),
};

const rootUri = pathToFileURL(root).href;
// `testMode` drops the server's 500ms diagnostics debounce and makes it announce `serverReady`
// once the workspace projects are discovered.
const ready = notification("@/tailwindCSS/serverReady");
const initialized = request("initialize", {
  processId: process.pid,
  rootUri,
  workspaceFolders: [{ uri: rootUri, name: root }],
  capabilities: { workspace: { configuration: true } },
  initializationOptions: { testMode: true },
}).then(() => {
  write({ method: "initialized", params: {} });
  return ready;
});

async function lint({ uri, languageId, text }: Request): Promise<Problem[]> {
  await initialized;
  // The server never publishes diagnostics for documents outside its projects. `getProject` can't
  // tell those apart from projects still initializing, but `sortSelection` reports `no-project`.
  const { error } = await request<{ error?: string }>("@/tailwindCSS/sortSelection", {
    uri,
    classLists: [],
  });
  if (error === "no-project") return [];

  const published = notification<{ uri: string; diagnostics: Diagnostic[] }>(
    "textDocument/publishDiagnostics",
    (params) => params.uri === uri,
  );
  write({
    method: "textDocument/didOpen",
    params: { textDocument: { uri, languageId, version: 1, text } },
  });
  try {
    const { diagnostics } = await published;
    if (diagnostics.length === 0) return [];
    const actions = await Promise.all(
      diagnostics.map((diagnostic) =>
        request<CodeAction[]>("textDocument/codeAction", {
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        }),
      ),
    );

    const lineStarts = [0];
    for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1))
      lineStarts.push(i + 1);

    return diagnostics.map(({ code, message, range: { start, end } }, i) => ({
      code,
      message,
      loc: {
        start: { line: start.line + 1, column: start.character },
        end: { line: end.line + 1, column: end.character },
      },
      actions: actions[i]!.map(({ title, edit }) => ({
        title,
        fixes: edit.changes[uri]!.map(({ range: { start, end }, newText }) => ({
          range: [lineStarts[start.line]! + start.character, lineStarts[end.line]! + end.character],
          text: newText,
        })),
      })),
    }));
  } finally {
    write({ method: "textDocument/didClose", params: { textDocument: { uri } } });
  }
}

port.on("message", async (req: Request) => {
  let response: Response;
  try {
    response = { problems: await lint(req) };
  } catch (error) {
    response = { error: String(error) };
  }
  port.postMessage(response);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
