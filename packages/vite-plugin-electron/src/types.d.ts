// Types of the virtual module provided by @aio-ai/vite-plugin-electron to the main process.
// Reference with `/// <reference types="@aio-ai/vite-plugin-electron/types" />`.

declare module "virtual:vite-plugin-electron" {
  /**
   * URL of the dev server root in dev, or the renderer's `index.html` as a
   * `file://` URL inside the app in production. Other pages resolve against it:
   * `new URL("settings.html", rendererURL)`.
   */
  export const rendererURL: string;
  /**
   * Absolute path of the bundled preload script, for `webPreferences.preload`.
   * `undefined` when the project has no preload script.
   */
  export const preload: string | undefined;
}
