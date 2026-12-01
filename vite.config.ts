import { defineConfig } from "vite-plus";

const ignorePatterns = ["packages/frontend/src/routeTree.gen.ts"];

export default defineConfig({
  lint: {
    options: { typeAware: true, typeCheck: true },
    ignorePatterns,
  },
  fmt: {
    ignorePatterns,
    sortImports: true,
    sortPackageJson: true,
    sortTailwindcss: true,
  },
});
