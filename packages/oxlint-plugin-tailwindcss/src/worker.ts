// Drives the Tailwind CSS language server over stdio. The lint rules run synchronously, so the
// main thread blocks on `signal` while this worker talks to the server asynchronously.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { workerData, type MessagePort } from "node:worker_threads";

import {
  LspFrameParser,
  toProblems,
  type CodeAction,
  type Diagnostic,
  type Problem,
} from "./protocol.ts";

export type { Problem } from "./protocol.ts";

export interface WorkerData {
  port: MessagePort;
  /** Slot 0: completion state (0=pending, 1=done, 2=exited). Slot 1: language server PID. */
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

export type Response = { problems: Problem[] } | { error: string; fatal?: boolean };

interface Message {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { message: string };
}

const MAX_STDERR_CHARS = 4096;

const { port, signal, root, codes, settings } = workerData as WorkerData;

const server = spawn(
  process.execPath,
  [
    createRequire(import.meta.url).resolve(
      "@tailwindcss/language-server/bin/tailwindcss-language-server",
    ),
    "--stdio",
  ],
  { stdio: ["pipe", "pipe", "pipe"] },
);

if (server.pid !== undefined) {
  Atomics.store(signal, 1, server.pid);
}

let stderrTail = "";
server.stderr.setEncoding("utf8");
server.stderr.on("data", (chunk: string) => {
  stderrTail = (stderrTail + chunk).slice(-MAX_STDERR_CHARS);
});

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
  reject: (error: Error) => void;
}>();
let exited: Error | undefined;

function failAll(reason: string) {
  if (exited) return;
  const detail = stderrTail.trim();
  exited = new Error(detail ? `${reason}\n${detail}` : reason);
  Atomics.store(signal, 1, 0);
  for (const { reject } of pending.values()) reject(exited);
  pending.clear();
  for (const { reject } of waiters) reject(exited);
  waiters.clear();
}

server.on("error", (error) => {
  failAll(`Tailwind CSS language server failed to start: ${error.message}`);
});

server.on("exit", (code, sig) => {
  failAll(`Tailwind CSS language server exited (${sig ?? `code ${code}`})`);
});

function killServer() {
  if (!server.killed && server.exitCode === null) {
    server.kill();
  }
}

port.on("close", killServer);
process.on("exit", killServer);

function write(message: Message) {
  if (exited || server.stdin.destroyed) return;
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
  if (exited) return Promise.reject(exited);
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  waiters.add({
    method,
    test: test as (params: unknown) => boolean,
    resolve: resolve as (params: unknown) => void,
    reject,
  });
  return promise;
}

function handle(message: Message) {
  if (message.method === undefined) {
    if (message.id === undefined) return;
    const callbacks = pending.get(message.id);
    if (!callbacks) return;
    pending.delete(message.id);
    if (message.error) callbacks.reject(new Error(message.error.message));
    else callbacks.resolve(message.result);
  } else if (message.id !== undefined) {
    write({
      id: message.id,
      result:
        message.method === "workspace/configuration"
          ? ((message.params as { items?: { section?: string }[] } | undefined)?.items?.map(
              ({ section }) => (section === "tailwindCSS" ? configuration : null),
            ) ?? [])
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

const parser = new LspFrameParser();
server.stdout.on("data", (chunk: Buffer) => {
  try {
    for (const message of parser.push(chunk)) {
      handle(message as Message);
    }
  } catch (error) {
    failAll(`Tailwind CSS language server protocol error: ${String(error)}`);
    killServer();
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
// Prevent an unhandled rejection if the server crashes before the first lint request arrives.
void initialized.catch(() => {});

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
        request<CodeAction[] | null>("textDocument/codeAction", {
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        }),
      ),
    );
    return toProblems(uri, text, diagnostics, actions);
  } finally {
    write({ method: "textDocument/didClose", params: { textDocument: { uri } } });
  }
}

port.on("message", async (req: Request) => {
  let response: Response;
  try {
    response = { problems: await lint(req) };
  } catch (error) {
    response = {
      error: error instanceof Error ? error.message : String(error),
      fatal: exited !== undefined,
    };
  }
  port.postMessage(response);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
