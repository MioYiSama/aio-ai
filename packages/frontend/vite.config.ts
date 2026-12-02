import { resolve } from "node:path";

import solidSvgr from "@aio-ai/solid-svgr";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig, type Plugin } from "vite";

// Paraglide resolves relative paths against the cwd, which is packages/app when the app builds.
const root = import.meta.dirname;

// Chromium always supports woff2, so dropping KaTeX's legacy woff/ttf fallbacks saves ~817 KB.
const katexWoff2Only: Plugin = {
  name: "aio-ai:katex-woff2-only",
  enforce: "pre",
  transform(code, id) {
    if (!/[\\/]katex[\\/]dist[\\/]katex(?:\.min)?\.css(?:$|\?)/.test(id)) return null;
    const stripped = code.replace(
      /,url\([^)]+\.(?:woff|ttf)\)\s*format\(["'](?:woff|truetype)["']\)/g,
      "",
    );
    return stripped === code ? null : { code: stripped, map: null };
  },
};

export default defineConfig({
  plugins: [
    katexWoff2Only,
    paraglideVitePlugin({
      project: resolve(root, "project.inlang"),
      outdir: resolve(root, "src/paraglide"),
      emitTsDeclarations: true,
      strategy: ["localStorage", "preferredLanguage", "baseLocale"],
    }),
    tanstackRouter({
      target: "solid",
      autoCodeSplitting: true,
      tmpDir: "./node_modules/.tanstack",
    }),
    solidSvgr({ svgProps: { "aria-hidden": "true" } }),
    solid(),
    tailwindcss(),
  ],
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
});
