import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { readMigrationsFromRecord } from "drizzle-orm/migrator.utils";
import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { migrateSync } from "drizzle-orm/sqlite-core";

const migrationFiles = import.meta.glob<string>("../../drizzle/*/migration.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const client = new DatabaseSync(path);
  client.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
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
  return db;
}
export type Database = NodeSQLiteDatabase & { $client: DatabaseSync };
