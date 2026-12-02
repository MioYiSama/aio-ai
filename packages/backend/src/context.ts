import { os } from "@orpc/server";

import type { Database } from "./db";

export interface Secrets {
  encrypt(plain: string): Uint8Array;
  decrypt(cipher: Uint8Array): string;
}
export interface Context {
  db: Database;
  secrets: Secrets;
}
export const base = os.$context<Context>();
