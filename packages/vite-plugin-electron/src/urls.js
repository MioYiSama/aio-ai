// URL helpers of the main process runtime, free of Electron imports so they can be tested in Node.
import path from "node:path";

/**
 * Tells whether `url` belongs to the renderer at `rendererURL`: same scheme and host.
 * Compares these instead of `URL#origin`, which is `"null"` for custom schemes such as `app:`.
 * @param {string} rendererURL
 * @returns {(url: string) => boolean}
 */
export function rendererMatcher(rendererURL) {
  const { protocol, host } = new URL(rendererURL);
  return (url) => {
    const parsed = URL.parse(url);
    return parsed !== null && parsed.protocol === protocol && parsed.host === host;
  };
}

/**
 * File served for a request to the renderer's scheme, always inside `dir`. Paths without an
 * extension are routes of the single-page app: they get `index.html`, as do malformed paths
 * and paths escaping `dir`.
 * @param {string} dir directory of the built renderer
 * @param {string} url request URL, e.g. `app://renderer/assets/index.js`
 * @returns {string}
 */
export function rendererFile(dir, url) {
  const index = path.join(dir, "index.html");
  const pathname = URL.parse(url)?.pathname;
  if (!pathname) return index;
  let decoded;
  try {
    // `%2F` and `%5C` decode to separators: `path.join` below normalizes the result.
    decoded = decodeURIComponent(pathname);
  } catch {
    return index;
  }
  if (decoded.includes("\0")) return index;
  const file = path.join(dir, decoded);
  const relative = path.relative(dir, file);
  const outside =
    relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  return outside || !path.extname(file) ? index : file;
}
