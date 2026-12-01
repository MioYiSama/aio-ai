import { builtinModules } from "node:module";
import { resolve } from "node:path";

import { build, defineConfig } from "vite";

const external = ["electron", /^node:/, ...builtinModules];
const nodeEnv = (input: string, format: "es" | "cjs", entryFileNames: string) => ({
  consumer: "server" as const,
  resolve: { noExternal: true },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    rolldownOptions: { input, external, output: { format, entryFileNames } },
  },
});

export default defineConfig({
  environments: {
    main: nodeEnv("src/main.ts", "es", "main.js"),
    preload: nodeEnv("src/preload.ts", "cjs", "preload.cjs"),
  },
  builder: {
    async buildApp(builder) {
      await build({
        root: resolve(import.meta.dirname, "../frontend"),
        build: { outDir: resolve(import.meta.dirname, "dist/renderer"), emptyOutDir: true },
      });
      await builder.build(builder.environments.main);
      await builder.build(builder.environments.preload);
    },
  },
});
