import { resolve } from "node:path";

import solidSvgr from "@aio-ai/solid-svgr";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig } from "vite";

// Paraglide resolves relative paths against the cwd, which is packages/app when the app builds.
const root = import.meta.dirname;

export default defineConfig({
  plugins: [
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
