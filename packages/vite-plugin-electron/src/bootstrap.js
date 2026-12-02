// Entry of the Electron main process during `vite dev`.
//
// Instead of a bundle, the app's main entry is executed by Vite's module runner:
// modules are transformed on demand by the dev server and fetched over the IPC
// pipe of this process, dependencies are imported natively from node_modules.
import { app } from "electron";
import { ESModulesEvaluator, ModuleRunner } from "vite/module-runner";

/** @param {string} entry absolute path of the main process entry */
export async function start(entry) {
  const runner = new ModuleRunner(
    {
      transport: {
        connect({ onMessage, onDisconnection }) {
          process.on("message", onMessage);
          process.once("disconnect", onDisconnection);
        },
        send(payload) {
          if (process.connected) process.send?.(payload);
        },
      },
      // Changes relaunch the whole process, see ElectronMainEnvironment.
      hmr: false,
    },
    new ESModulesEvaluator(),
  );
  // The dev server closed the pipe to relaunch or stop the app, or is gone:
  // quit gracefully, it kills the process if the app vetoes quitting.
  process.once("disconnect", () => app.quit());

  // Electron emits `ready` only once the ESM entry has evaluated, so APIs that must
  // run before `ready` (protocol.registerSchemesAsPrivileged, ...) keep working.
  try {
    await runner.import(entry);
  } catch (error) {
    // Keep the process alive: saving the fixed file relaunches the app, as does
    // creating a missing one (the dev server only knows files that loaded).
    if (process.connected) {
      process.send?.({ type: "custom", event: "vite-plugin-electron:load-failed" });
    }
    // Errors raised by the dev server (e.g. syntax errors) carry `runnerError`:
    // their message holds the code frame, their stack is the server's.
    console.error(
      error instanceof Error ? ("runnerError" in error ? error.message : error.stack) : error,
    );
  }
}
