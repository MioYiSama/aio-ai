import { os } from "@orpc/server";

import type { Database } from "./db";

export interface Secrets {
  encrypt(plain: string): Promise<Buffer>;
  decrypt(cipher: Buffer): Promise<string>;
}
export interface Context {
  db: Database;
  secrets: Secrets;
}
export const base = os.$context<Context>();
