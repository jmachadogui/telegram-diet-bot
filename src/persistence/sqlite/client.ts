import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type SqliteDatabase = Database.Database;

export type OpenSqliteOptions = {
  filePath: string;
  schemaSql?: string;
};

export function openSqliteDatabase(options: OpenSqliteOptions): SqliteDatabase {
  ensureDatabaseDirectory(options.filePath);

  const database = new Database(options.filePath);
  database.pragma("foreign_keys = ON");
  runMigrations(database, options.schemaSql ?? loadSchemaSql());

  return database;
}

export function runMigrations(database: SqliteDatabase, schemaSql = loadSchemaSql()): void {
  database.exec(schemaSql);
}

export function closeSqliteDatabase(database: SqliteDatabase): void {
  database.close();
}

export function loadSchemaSql(): string {
  const schemaPaths = [
    fileURLToPath(new URL("./schema.sql", import.meta.url)),
    resolve(process.cwd(), "src/persistence/sqlite/schema.sql")
  ];

  const schemaPath = schemaPaths.find((candidate) => existsSync(candidate));
  if (schemaPath === undefined) {
    throw new Error("SQLite schema file was not found");
  }

  return readFileSync(schemaPath, "utf8");
}

function ensureDatabaseDirectory(filePath: string): void {
  if (filePath === ":memory:" || filePath.startsWith("file:")) {
    return;
  }

  mkdirSync(dirname(resolve(filePath)), { recursive: true });
}
