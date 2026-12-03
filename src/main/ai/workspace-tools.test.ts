import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { createWorkspaceTools } from "./workspace-tools";

let root: string;
let other: string;
let read: (input: unknown) => Promise<any>;
let write: (input: unknown) => Promise<any>;
let edit: (input: unknown) => Promise<any>;
let bash: (input: unknown) => Promise<any>;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "aio-ws-")));
  other = realpathSync(mkdtempSync(join(tmpdir(), "aio-ws-other-")));
  const tools = createWorkspaceTools(root);
  [read, write, edit, bash] = tools.map(
    (tool) => (input: unknown) => tool.execute!(input) as Promise<any>,
  );
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(other, { recursive: true, force: true });
});

describe("workspace tools", () => {
  it("keeps paths inside the project folder", async () => {
    await expect(read({ path: "../x" })).rejects.toThrow("outside the project folder");
    await expect(read({ path: "/etc/hosts" })).rejects.toThrow("outside the project folder");
  });

  it.skipIf(process.platform === "win32")(
    "does not follow symlinks out of the folder",
    async () => {
      symlinkSync(other, join(root, "link"));
      await expect(write({ path: "link/a.txt", content: "x" })).rejects.toThrow(
        "outside the project folder",
      );
      symlinkSync(join(other, "missing.txt"), join(root, "dangling"));
      await expect(write({ path: "dangling", content: "x" })).rejects.toThrow(
        "outside the project folder",
      );
    },
  );

  it("writes nested files and reads numbered lines and directories", async () => {
    expect(await write({ path: "a/b/c.txt", content: "1\n2\n3\n" })).toEqual({
      path: "a/b/c.txt",
      bytes: 6,
    });
    expect(await read({ path: "a/b/c.txt", offset: 2, limit: 1 })).toBe(
      "2\t2\n\n(Showing lines 2-2 of 3. Use offset 3 to continue.)",
    );
    expect(await read({ path: "a/b/c.txt", offset: null })).toBe("1\t1\n2\t2\n3\t3");
    await expect(read({ path: "a/b/c.txt", offset: 4 })).rejects.toThrow("past the end");
    expect(await read({ path: "a" })).toBe("b/");
  });

  it("edits exact text", async () => {
    writeFileSync(join(root, "x.txt"), "x x");
    await expect(edit({ path: "x.txt", oldString: "x", newString: "y" })).rejects.toThrow(
      "2 places",
    );
    expect(
      await edit({ path: "x.txt", oldString: "x", newString: "$&", replaceAll: true }),
    ).toEqual({ path: "x.txt", replacements: 2 });
    expect(readFileSync(join(root, "x.txt"), "utf8")).toBe("$& $&");
    await expect(edit({ path: "x.txt", oldString: "zzz", newString: "y" })).rejects.toThrow(
      "not found",
    );

    writeFileSync(join(root, "crlf.txt"), "a\r\nb\r\nc\r\n");
    expect(await edit({ path: "crlf.txt", oldString: "a\nb", newString: "A\nB" })).toEqual({
      path: "crlf.txt",
      replacements: 1,
    });
    expect(readFileSync(join(root, "crlf.txt"), "utf8")).toBe("A\r\nB\r\nc\r\n");
  });

  it.skipIf(process.platform === "win32")("runs commands in the folder", async () => {
    const pwd = await bash({ command: "pwd" });
    expect(pwd.output.trim()).toBe(root);
    expect(pwd.exitCode).toBe(0);

    const failed = await bash({ command: "echo err >&2; exit 3" });
    expect(failed.exitCode).toBe(3);
    expect(failed.output).toContain("err");
  });

  it.skipIf(process.platform === "win32")("kills commands that time out", async () => {
    const started = Date.now();
    const result = await bash({ command: "sleep 5", timeout: 1 });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.timedOut).toBe(true);
  });
});
