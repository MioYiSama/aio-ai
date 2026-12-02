import { spawn } from "node:child_process";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { toolDefinition } from "@tanstack/ai";
import * as v from "valibot";

const maxReadBytes = 10 * 1024 * 1024;
const binarySniffBytes = 8000;
const defaultReadLines = 2000;
const maxLineLength = 2000;
const maxDirectoryEntries = 1000;
const defaultTimeoutSeconds = 120;
const maxTimeoutSeconds = 600;
const outputHeadChars = 10_000;
const outputTailChars = 20_000;
const exitGraceMs = 50;

const shell =
  process.platform === "win32"
    ? {
        file: "powershell.exe",
        args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"],
        name: "PowerShell",
      }
    : {
        file: process.env.SHELL || "/bin/sh",
        args: ["-lc"],
        name: path.basename(process.env.SHELL || "sh"),
      };

const osNames: Partial<Record<NodeJS.Platform, string>> = {
  darwin: "macOS",
  win32: "Windows",
  linux: "Linux",
};

export function workspaceSystemPrompt(root: string): string {
  const os = osNames[process.platform] ?? process.platform;
  return `You are working in the local folder ${root} on ${os}. Use the read, write, edit and bash tools to inspect and change files there. Relative paths resolve against this folder; read, write and edit cannot reach outside it. bash runs ${shell.name} with this folder as its working directory. Read a file before editing it, and keep changes to what the user asks for.`;
}

function isOutside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

/** Resolves `input` against `root`, rejecting paths and symlinks that lead outside it. */
async function resolveInside(root: string, input: string): Promise<string> {
  const outside = `Path is outside the project folder: ${input}`;
  const target = path.resolve(root, input);
  if (isOutside(root, target)) throw new Error(outside);

  // The nearest existing ancestor decides where the path really lands. A dangling symlink
  // is followed to its destination, because writing through it would create that file.
  let probe = target;
  for (;;) {
    let real: string;
    try {
      real = await realpath(probe);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const link = await lstat(probe).then(
        (stats) => stats.isSymbolicLink(),
        () => false,
      );
      const next = link
        ? path.resolve(path.dirname(probe), await readlink(probe))
        : path.dirname(probe);
      if (next === probe) throw error;
      probe = next;
      continue;
    }
    if (isOutside(root, real)) throw new Error(outside);
    return target;
  }
}

const readInput = v.object({
  path: v.string(),
  offset: v.nullish(v.pipe(v.number(), v.integer(), v.minValue(1))),
  limit: v.nullish(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(defaultReadLines))),
});

const read = toolDefinition({
  name: "read",
  description: `Read a file or list a directory in the project folder. File output has one line per file line, formatted as <number><TAB><text>; the number and TAB are not part of the file. Reads up to ${defaultReadLines} lines from offset (1-based); a note at the end gives the offset to continue from. Lines longer than ${maxLineLength} characters are cut. Directories list subdirectories (ending in /) first, then files.`,
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File or directory, relative to the project folder" },
      offset: { type: "integer", minimum: 1, description: "First line to read, starting at 1" },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: defaultReadLines,
        description: `Number of lines to read, ${defaultReadLines} by default`,
      },
    },
    required: ["path"],
    additionalProperties: false,
  },
});

async function listDirectory(target: string): Promise<string> {
  const entries = await readdir(target, { withFileTypes: true });
  if (entries.length === 0) return "(empty directory)";
  const byName = (a: string, b: string) => a.localeCompare(b);
  const names = [
    ...entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${entry.name}/`)
      .sort(byName),
    ...entries
      .filter((entry) => !entry.isDirectory())
      .map((entry) => entry.name)
      .sort(byName),
  ];
  const shown = names.slice(0, maxDirectoryEntries).join("\n");
  const more = names.length - maxDirectoryEntries;
  return more > 0 ? `${shown}\n(… ${more} more entries)` : shown;
}

async function readTextFile(
  target: string,
  size: number,
  offset: number | null | undefined,
  limit: number | null | undefined,
): Promise<string> {
  if (size > maxReadBytes)
    throw new Error("File is larger than 10 MB; use bash to read part of it");
  const buffer = await readFile(target);
  if (buffer.subarray(0, binarySniffBytes).includes(0))
    throw new Error("Binary file; use bash to inspect it");
  const text = buffer.toString("utf8");
  if (text === "") return "(empty file)";
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const total = lines.length;
  const start = offset ?? 1;
  if (start > total)
    throw new Error(`offset ${start} is past the end of the file (${total} lines)`);
  const end = Math.min(total, start + (limit ?? defaultReadLines) - 1);
  const body = lines
    .slice(start - 1, end)
    .map((line, index) => {
      const shown = line.length > maxLineLength ? `${line.slice(0, maxLineLength)}…` : line;
      return `${start + index}\t${shown}`;
    })
    .join("\n");
  return end < total
    ? `${body}\n\n(Showing lines ${start}-${end} of ${total}. Use offset ${end + 1} to continue.)`
    : body;
}

const writeInput = v.object({ path: v.string(), content: v.string() });

const write = toolDefinition({
  name: "write",
  description:
    "Create or overwrite a file in the project folder with the given content. Missing parent directories are created. Prefer edit for changing part of an existing file.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path, relative to the project folder" },
      content: { type: "string", description: "Complete new file content" },
    },
    required: ["path", "content"],
    additionalProperties: false,
  },
});

const editInput = v.object({
  path: v.string(),
  oldString: v.pipe(v.string(), v.minLength(1)),
  newString: v.string(),
  replaceAll: v.nullish(v.boolean()),
});

const edit = toolDefinition({
  name: "edit",
  description:
    "Replace exact text in a file in the project folder. oldString must match the file exactly, including whitespace and indentation, and must be unique unless replaceAll is set. Read the file first, and include enough surrounding lines to make oldString unique.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path, relative to the project folder" },
      oldString: { type: "string", minLength: 1, description: "Exact text to replace" },
      newString: { type: "string", description: "Replacement text" },
      replaceAll: { type: "boolean", description: "Replace every match instead of exactly one" },
    },
    required: ["path", "oldString", "newString"],
    additionalProperties: false,
  },
});

const bashInput = v.object({
  command: v.pipe(v.string(), v.minLength(1)),
  timeout: v.nullish(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(maxTimeoutSeconds))),
});

const bash = toolDefinition({
  name: "bash",
  description: `Run a command with ${shell.name} in the project folder. Stdin is closed, so interactive commands fail; pass flags that avoid prompts. Do not start servers, watchers or other background processes. The command is killed after the timeout (${defaultTimeoutSeconds} seconds by default, at most ${maxTimeoutSeconds}). Stdout and stderr are combined; when the output is longer than ${outputHeadChars + outputTailChars} characters, only the first ${outputHeadChars} and last ${outputTailChars} are kept.`,
  inputSchema: {
    type: "object",
    properties: {
      command: { type: "string", minLength: 1, description: "Command to run" },
      timeout: {
        type: "integer",
        minimum: 1,
        maximum: maxTimeoutSeconds,
        description: `Timeout in seconds, ${defaultTimeoutSeconds} by default`,
      },
    },
    required: ["command"],
    additionalProperties: false,
  },
});

interface CommandResult {
  exitCode: number | null;
  timedOut: boolean;
  output: string;
}

function killTree(pid: number | undefined) {
  if (pid === undefined) return;
  try {
    if (process.platform === "win32")
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-pid, "SIGKILL");
  } catch {
    // The process already exited.
  }
}

function runCommand(
  root: string,
  command: string,
  timeoutSeconds: number,
  signal: AbortSignal | undefined,
): Promise<CommandResult> {
  if (signal?.aborted) return Promise.reject(new Error("Command was cancelled"));
  const { promise, resolve, reject } = Promise.withResolvers<CommandResult>();
  const child = spawn(shell.file, [...shell.args, command], {
    cwd: root,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  });

  let head = "";
  let tail = "";
  let omitted = 0;
  let timedOut = false;
  let done = false;
  let exitTimer: NodeJS.Timeout | undefined;

  const append = (chunk: string) => {
    if (head.length < outputHeadChars) {
      const room = outputHeadChars - head.length;
      head += chunk.slice(0, room);
      chunk = chunk.slice(room);
      if (chunk === "") return;
    }
    tail += chunk;
    if (tail.length > outputTailChars) {
      omitted += tail.length - outputTailChars;
      tail = tail.slice(-outputTailChars);
    }
  };

  const timer = setTimeout(() => {
    timedOut = true;
    killTree(child.pid);
  }, timeoutSeconds * 1000);

  const finish = (settle: () => void) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    clearTimeout(exitTimer);
    signal?.removeEventListener("abort", onAbort);
    child.stdout.destroy();
    child.stderr.destroy();
    settle();
  };
  const succeed = (exitCode: number | null) =>
    finish(() => {
      const output = omitted
        ? `${head}\n\n… ${omitted} characters omitted …\n\n${tail}`
        : head + tail;
      resolve({ exitCode, timedOut, output: stripVTControlCharacters(output) });
    });
  function onAbort() {
    killTree(child.pid);
    finish(() => reject(new Error("Command was cancelled")));
  }

  signal?.addEventListener("abort", onAbort, { once: true });
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  child.on("error", (error) => finish(() => reject(error)));
  child.on("close", succeed);
  // Background children can keep the pipes open after the shell exits.
  child.on("exit", (code) => {
    exitTimer = setTimeout(() => succeed(code), exitGraceMs);
  });
  return promise;
}

export function createWorkspaceTools(root: string) {
  return [
    read.server(async (input) => {
      const { path: file, offset, limit } = v.parse(readInput, input);
      const target = await resolveInside(root, file);
      const stats = await stat(target);
      return stats.isDirectory()
        ? listDirectory(target)
        : readTextFile(target, stats.size, offset, limit);
    }),
    write.server(async (input) => {
      const { path: file, content } = v.parse(writeInput, input);
      const target = await resolveInside(root, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, "utf8");
      return {
        path: path.relative(root, target).split(path.sep).join("/"),
        bytes: Buffer.byteLength(content),
      };
    }),
    edit.server(async (input) => {
      let { path: file, oldString, newString, replaceAll } = v.parse(editInput, input);
      if (oldString === newString) throw new Error("oldString and newString are identical");
      const target = await resolveInside(root, file);
      const text = await readFile(target, "utf8");
      let count = text.split(oldString).length - 1;
      if (count === 0 && text.includes("\r\n")) {
        oldString = oldString.replace(/\r?\n/g, "\r\n");
        newString = newString.replace(/\r?\n/g, "\r\n");
        count = text.split(oldString).length - 1;
      }
      if (count === 0) throw new Error("oldString was not found in the file");
      if (count > 1 && !replaceAll)
        throw new Error(
          `oldString matches ${count} places; include more surrounding text or set replaceAll`,
        );
      await writeFile(target, text.split(oldString).join(newString), "utf8");
      return { path: path.relative(root, target).split(path.sep).join("/"), replacements: count };
    }),
    bash.server(async (input, context) => {
      const { command, timeout } = v.parse(bashInput, input);
      return runCommand(root, command, timeout ?? defaultTimeoutSeconds, context?.abortSignal);
    }),
  ];
}
