import { os } from "@orpc/server";

import type { Database } from "#main/db/index.ts";
import type { Theme } from "#main/shared.ts";

export interface DecryptResult {
  result: string;
  shouldReEncrypt?: boolean;
}

export interface Secrets {
  isAvailable?(): boolean;
  encrypt(plain: string): Promise<Buffer>;
  decrypt(cipher: Buffer): Promise<string | DecryptResult>;
}

export interface Context {
  db: Database;
  secrets: Secrets;
  pickDirectory(): Promise<string | null>;
  setTheme(theme: Theme): void;
}

export const base = os.$context<Context>();
