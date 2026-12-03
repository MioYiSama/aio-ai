import { resolve } from "node:path";

import solidSvgr from "@aio-ai/solid-svgr";
import electron from "@aio-ai/vite-plugin-electron";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig, type Plugin } from "vite-plus";

// The renderer plugins resolve relative paths against Vite's root (src/renderer) or the cwd.
const renderer = (path: string) => resolve(import.meta.dirname, "src/renderer", path);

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

const ignorePatterns = [
  ".agents",
  "drizzle",
  "src/renderer/routeTree.gen.ts",
  "src/renderer/paraglide",
];

export default defineConfig({
  // The root package is the app; vp would otherwise ask which workspace package to run.
  defaultPackage: ".",
  plugins: [
    electron({
      icon: "assets/icon.png",
      renderer: {
        plugins: [
          katexWoff2Only,
          paraglideVitePlugin({
            project: resolve(import.meta.dirname, "project.inlang"),
            outdir: renderer("paraglide"),
            emitTsDeclarations: true,
            strategy: ["localStorage", "preferredLanguage", "baseLocale"],
          }),
          tanstackRouter({
            target: "solid",
            autoCodeSplitting: true,
            routesDirectory: renderer("routes"),
            generatedRouteTree: renderer("routeTree.gen.ts"),
            tmpDir: resolve(import.meta.dirname, "node_modules/.tanstack"),
          }),
          solidSvgr({ svgProps: { "aria-hidden": "true" } }),
          solid(),
          tailwindcss(),
        ],
      },
    }),
  ],
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  lint: {
    ignorePatterns,
    options: { typeAware: true, typeCheck: true },
    jsPlugins: ["@aio-ai/oxlint-plugin-tailwindcss"],
    rules: {
      "typescript/no-deprecated": "error",
    },
    overrides: [
      {
        files: ["src/renderer/**"],
        rules: {
          "tailwindcss/css-conflict": "error",
          "tailwindcss/invalid-apply": "error",
          "tailwindcss/invalid-config-path": "error",
          "tailwindcss/invalid-screen": "error",
          "tailwindcss/invalid-source-directive": "error",
          "tailwindcss/invalid-tailwind-directive": "error",
          "tailwindcss/invalid-variant": "error",
          "tailwindcss/recommended-variant-order": "warn",
          "tailwindcss/suggest-canonical-classes": "warn",
          "tailwindcss/used-blocklisted-class": "error",
        },
      },
    ],
  },
  fmt: {
    ignorePatterns,
    sortImports: true,
    sortPackageJson: true,
    sortTailwindcss: true,
  },
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["src/main/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        resolve: { conditions: ["browser", "development"] },
        test: {
          name: "renderer",
          include: ["src/renderer/**/*.test.{ts,tsx}"],
          environment: "node",
        },
      },
      {
        test: {
          name: "oxlint-plugin-tailwindcss",
          root: "packages/oxlint-plugin-tailwindcss",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "vite-plugin-electron",
          root: "packages/vite-plugin-electron",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "solid-svgr",
          root: "packages/solid-svgr",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
