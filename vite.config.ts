import { defineConfig } from "vite-plus";

const ignorePatterns = [
  ".agents",
  "packages/backend/drizzle",
  "packages/frontend/src/routeTree.gen.ts",
  "packages/frontend/src/paraglide",
];

export default defineConfig({
  defaultPackage: "packages/app",
  lint: {
    ignorePatterns,
    options: { typeAware: true, typeCheck: true },
    jsPlugins: ["@aio-ai/oxlint-plugin-tailwindcss"],
    rules: {
      "typescript/no-deprecated": "error",
    },
    overrides: [
      {
        files: ["packages/frontend/**"],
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
          name: "backend",
          root: "packages/backend",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "app",
          root: "packages/app",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        resolve: { conditions: ["browser", "development"] },
        test: {
          name: "frontend",
          root: "packages/frontend",
          include: ["src/**/*.test.{ts,tsx}"],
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
          name: "solid-svgr",
          root: "packages/solid-svgr",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
