import type { ChildProcess } from "node:child_process";

import {
  DevEnvironment,
  type HotChannel,
  type HotChannelClient,
  type HotPayload,
  type ResolvedConfig,
} from "vite";

import { LOAD_FAILED_EVENT, spawnElectron } from "./electron.ts";

type Listener = (data: unknown, client: HotChannelClient) => void;

/**
 * Hot channel over the Node IPC pipe of the Electron child process. The module
 * runner inside Electron fetches its modules through it.
 */
class IpcChannel implements HotChannel {
  /** The pipe is private to the child process, nothing to guard from the network. */
  readonly skipFsCheck = true;
  #listeners = new Map<string, Set<Listener>>();
  #client?: HotChannelClient;

  attach(child: ChildProcess): void {
    const client: HotChannelClient = {
      send: (payload) => {
        if (child.connected) child.send(payload);
      },
    };
    this.#client = client;
    child.on("message", (payload: HotPayload) => {
      if (payload.type === "custom") this.#emit(payload.event, payload.data, client);
    });
    child.once("disconnect", () => this.#emit("vite:client:disconnect", undefined, client));
    this.#emit("vite:client:connect", undefined, client);
  }

  send(payload: HotPayload): void {
    this.#client?.send(payload);
  }

  on(event: string, listener: Listener): void {
    let listeners = this.#listeners.get(event);
    if (!listeners) this.#listeners.set(event, (listeners = new Set()));
    listeners.add(listener);
  }

  off(event: string, listener: Listener): void {
    this.#listeners.get(event)?.delete(listener);
  }

  #emit(event: string, data: unknown, client: HotChannelClient): void {
    for (const listener of this.#listeners.get(event) ?? []) listener(data, client);
  }
}

export interface LaunchOptions {
  /** Electron binary. */
  electron: string;
  /** App directory passed to Electron. */
  appDir: string;
  cwd: string;
}

/** Grace period for the app to quit before it is killed. */
const QUIT_TIMEOUT = 3000;

/**
 * Dev environment of the Electron main process. Owns the Electron process:
 * modules are served unbundled to the module runner running inside it.
 * No HMR: a main process can't be patched in place (windows, IPC handlers and
 * app listeners would be registered twice), any change relaunches it.
 */
export class ElectronMainEnvironment extends DevEnvironment {
  readonly #channel: IpcChannel;
  #launch?: LaunchOptions;
  #child?: ChildProcess;
  #restarting?: Promise<void>;
  #loadFailed = false;
  /** Called when Electron exits on its own, i.e. not stopped by the dev server. */
  onExit?: (code: number | null, signal: NodeJS.Signals | null) => void;

  constructor(name: string, config: ResolvedConfig) {
    const channel = new IpcChannel();
    super(name, config, { hot: false, transport: channel });
    this.#channel = channel;
    this.hot.on(LOAD_FAILED_EVENT, () => {
      this.#loadFailed = true;
    });
  }

  /** Whether the running app failed to load its main entry. */
  get loadFailed(): boolean {
    return this.#loadFailed;
  }

  launch(options: LaunchOptions): void {
    this.#launch = options;
    this.#spawn();
  }

  /** Relaunches Electron; concurrent calls share one relaunch. */
  restart(): Promise<void> {
    if (!this.#launch) return Promise.resolve();
    return (this.#restarting ??= this.#stop().then(() => {
      this.#restarting = undefined;
      // close() may have run while stopping.
      if (!this.#launch) return;
      this.logger.info("electron relaunched", { timestamp: true });
      this.#spawn();
    }));
  }

  override async close(): Promise<void> {
    this.#launch = undefined;
    await this.#stop();
    await super.close();
  }

  #spawn(): void {
    const { electron, appDir, cwd } = this.#launch!;
    const child = spawnElectron(electron, appDir, cwd, true);
    this.#child = child;
    this.#loadFailed = false;
    this.#channel.attach(child);
    child.once("error", (error) =>
      this.logger.error(`failed to launch electron: ${error.message}`, { error }),
    );
    child.once("exit", (code, signal) => {
      if (this.#child !== child) return;
      this.#child = undefined;
      this.onExit?.(code, signal);
    });
  }

  #stop(): Promise<void> {
    const child = this.#child;
    this.#child = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      return Promise.resolve();
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    // Closing the IPC pipe makes the bootstrap call `app.quit()`: `before-quit`
    // and friends run on every platform, where `child.kill()` is a hard kill on
    // Windows. Kill it if the app vetoes quitting.
    const timer = setTimeout(() => child.kill("SIGKILL"), QUIT_TIMEOUT);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    if (child.connected) child.disconnect();
    else child.kill();
    return promise;
  }
}
