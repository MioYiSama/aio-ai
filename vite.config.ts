import { defineConfig } from "vite-plus";

const ignorePatterns = [
  "packages/frontend/src/routeTree.gen.ts",
  "packages/frontend/src/paraglide/**",
];

export default defineConfig({
  defaultPackage: "packages/app",
  lint: {
    ignorePatterns,
    options: { typeAware: true, typeCheck: true },
  },
  fmt: {
    ignorePatterns,
    sortImports: true,
    sortPackageJson: true,
    sortTailwindcss: true,
  },
});
