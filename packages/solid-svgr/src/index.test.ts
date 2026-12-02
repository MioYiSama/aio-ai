import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

import solidSvgr from "./index";

async function loadSvg(svgContent: string, options?: Parameters<typeof solidSvgr>[0]) {
  const dir = mkdtempSync(join(tmpdir(), "aio-ai-svgr-test-"));
  const file = join(dir, "test-icon.svg");
  writeFileSync(file, svgContent, "utf8");
  try {
    const plugin = solidSvgr(options);
    const load = plugin.load as {
      handler: (this: { addWatchFile: (f: string) => void }, id: string) => Promise<string | null>;
    };
    return await load.handler.call({ addWatchFile: () => {} }, `${file}?solid&lang.tsx`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("@aio-ai/solid-svgr", () => {
  it("compiles an SVG into a Solid component with svgProps and replaceAttrValues", async () => {
    const code = await loadSvg(
      '<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#000" d="M0 0h24v24H0z"/></svg>',
      {
        dimensions: false,
        svgProps: { "aria-hidden": "true" },
        replaceAttrValues: { "#000": "currentColor" },
      },
    );
    expect(code).toContain("export default function SvgTestIcon(props)");
    expect(code).toContain('aria-hidden="true"');
    expect(code).toContain('fill="currentColor"');
    expect(code).not.toContain('width="24"');
    expect(code).toContain("{...props}");
  });

  it("supports titleProp and descProp with fallback text", async () => {
    const code = await loadSvg(
      '<svg><title>Original Title</title><desc>Original Desc</desc><circle r="5"/></svg>',
      { titleProp: true, descProp: true },
    );
    expect(code).toContain('import { omit } from "solid-js";');
    expect(code).toContain('omit(props, "title", "titleId", "desc", "descId")');
    expect(code).toContain('"Original Title"');
    expect(code).toContain('"Original Desc"');
  });
});
