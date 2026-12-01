import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    {
      name: "electron-starter",
      async buildApp(builder) {
        for (const env of ["main", "preload"]) {
          await builder.build(builder.environments[env]);
        }
      },
    },
  ],
  appType: "custom",
  input: "./src/main.",
});
