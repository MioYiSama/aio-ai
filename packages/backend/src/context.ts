import { os } from "@orpc/server";

import type { Database } from "./db";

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
}

export const base = os.$context<Context>();
