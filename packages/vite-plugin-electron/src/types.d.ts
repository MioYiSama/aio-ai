// Types of the virtual module provided by @aio-ai/vite-plugin-electron to the main process.
// Reference with `/// <reference types="@aio-ai/vite-plugin-electron/types" />`.

declare module "virtual:vite-plugin-electron" {
  /**
   * URL of the dev server root in dev, `app://renderer/` in production, where the
   * plugin serves the built renderer. Other pages resolve against it:
   * `new URL("settings.html", rendererURL)`.
   */
  export const rendererURL: string;
  /**
   * Absolute path of the bundled preload script, for `webPreferences.preload`.
   * `undefined` when the project has no preload script.
   */
  export const preload: string | undefined;
  /**
   * Absolute path of the `icon` option, for `BrowserWindow`'s `icon`; the plugin also sets it
   * as the macOS Dock icon. `undefined` in packaged apps, which carry their own icon, or
   * without the option.
   */
  export const icon: string | undefined;
  /** Whether `url` belongs to the renderer: same scheme and host as `rendererURL`. */
  export function isRendererURL(url: string): boolean;
}
