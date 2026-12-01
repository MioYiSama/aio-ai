import { extname } from "node:path";
import { pathToFileURL } from "node:url";
import {
  MessageChannel,
  receiveMessageOnPort,
  Worker,
  type MessagePort,
} from "node:worker_threads";

import { definePlugin, type Context, type Rule } from "@oxlint/plugins";

import type { Problem, Request, Response, WorkerData } from "./worker.ts";

/** Rule name → language server diagnostic code. Fixable rules apply their single code action. */
const checks = {
  "css-conflict": { code: "cssConflict", type: "problem", fixable: false },
  "invalid-apply": { code: "invalidApply", type: "problem", fixable: false },
  "invalid-config-path": { code: "invalidConfigPath", type: "problem", fixable: false },
  "invalid-screen": { code: "invalidScreen", type: "problem", fixable: false },
  "invalid-source-directive": { code: "invalidSourceDirective", type: "problem", fixable: false },
  "invalid-tailwind-directive": {
    code: "invalidTailwindDirective",
    type: "problem",
    fixable: false,
  },
  "invalid-variant": { code: "invalidVariant", type: "problem", fixable: false },
  "recommended-variant-order": {
    code: "recommendedVariantOrder",
    type: "suggestion",
    fixable: true,
  },
  "suggest-canonical-classes": {
    code: "suggestCanonicalClasses",
    type: "suggestion",
    fixable: true,
  },
  "used-blocklisted-class": { code: "usedBlocklistedClass", type: "problem", fixable: false },
} as const;

const languageIds: Record<string, string> = {
  ".jsx": "javascriptreact",
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "typescriptreact",
};

/** Covers starting the language server and loading the Tailwind CSS project. */
const timeout = 60_000;

let server: { worker: Worker; port: MessagePort; signal: Int32Array } | undefined;
let last: { filename: string; text: string; problems: Problem[] } | undefined;

function start(context: Context) {
  const { port1, port2 } = new MessageChannel();
  const signal = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(new URL("./worker.ts", import.meta.url), {
    workerData: {
      port: port2,
      signal,
      root: context.cwd,
      codes: Object.values(checks).map(({ code }) => code),
      settings: (context.settings.tailwindcss as Record<string, unknown> | undefined) ?? {},
    } satisfies WorkerData,
    transferList: [port2],
  });
  worker.unref();
  port1.unref();
  return { worker, port: port1, signal };
}

/** Diagnostics for the current file, shared by every rule. */
function lint(context: Context): Problem[] {
  const { filename } = context;
  const { text } = context.sourceCode;
  if (last?.filename === filename && last.text === text) return last.problems;

  server ??= start(context);
  Atomics.store(server.signal, 0, 0);
  server.port.postMessage({
    uri: pathToFileURL(filename).href,
    languageId: languageIds[extname(filename)] ?? "javascript",
    text,
  } satisfies Request);
  if (Atomics.wait(server.signal, 0, 0, timeout) === "timed-out") {
    // A late response would be read as the next file's, so start over with a fresh server.
    void server.worker.terminate();
    server = undefined;
    throw new Error("Timed out waiting for the Tailwind CSS language server");
  }
  const response = receiveMessageOnPort(server.port)!.message as Response;
  if ("error" in response) throw new Error(response.error);

  last = { filename, text, problems: response.problems };
  return response.problems;
}

export default definePlugin({
  meta: { name: "tailwindcss" },
  rules: Object.fromEntries(
    Object.entries(checks).map(([name, { code, type, fixable }]): [string, Rule] => [
      name,
      {
        meta: fixable ? { type, fixable: "code" } : { type, hasSuggestions: true },
        createOnce: (context) => ({
          Program() {
            for (const { code: problemCode, message, loc, actions } of lint(context)) {
              if (problemCode !== code) continue;
              if (fixable) {
                const [action] = actions;
                context.report({
                  message,
                  loc,
                  fix: actions.length === 1 ? () => action!.fixes : undefined,
                });
              } else {
                context.report({
                  message,
                  loc,
                  suggest: actions.map(({ title, fixes }) => ({ desc: title, fix: () => fixes })),
                });
              }
            }
          },
        }),
      },
    ]),
  ),
});
