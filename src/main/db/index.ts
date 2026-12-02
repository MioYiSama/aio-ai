import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { eq } from "drizzle-orm";
import { readMigrationsFromRecord } from "drizzle-orm/migrator.utils";
import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { migrateSync } from "drizzle-orm/sqlite-core";

import { settings } from "./schema";

const migrationFiles = import.meta.glob<string>("../../../drizzle/*/migration.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

function hardenDatabasePermissions(path: string) {
  if (process.platform === "win32") return;
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${path}${suffix}`;
    if (existsSync(file)) {
      try {
        chmodSync(file, 0o600);
      } catch (error) {
        console.warn(`[db] Failed to set 0600 permissions on ${file}:`, error);
      }
    }
  }
}

export function openDatabase(path: string) {
  const isFilePath = path !== ":memory:" && !path.startsWith("file:");
  if (isFilePath) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  }
  const client = new DatabaseSync(path);
  client.exec(
    "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;",
  );
  if (isFilePath) {
    hardenDatabasePermissions(path);
  }
  const db = drizzle({ client });
  const result = migrateSync(
    readMigrationsFromRecord(
      Object.fromEntries(
        Object.entries(migrationFiles).map(([file, sql]) => [file.split("/").at(-2)!, sql]),
      ),
    ),
    db._.session,
  );
  if (result) throw new Error(`Migration failed: ${JSON.stringify(result)}`);
  if (isFilePath) {
    hardenDatabasePermissions(path);
  }
  return db;
}

export function getSettingsRow(db: Database) {
  return db.select().from(settings).where(eq(settings.id, 1)).get();
}

export type Database = NodeSQLiteDatabase & { $client: DatabaseSync };
