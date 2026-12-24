import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/d1";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "../db/schema.js";
import type { Db } from "../db/client.js";
import {
  createD1Database,
  type D1QueryCounter,
  wrapD1WithQueryCounter,
} from "./d1-sqlite.js";
import { splitSqlStatements } from "./sql-split.js";

const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "../../drizzle");
const librarySeedDir = join(dirname(fileURLToPath(import.meta.url)), "../../seed/library");

export type SqlJsCompatDatabase = {
  exec: (sql: string) => Array<{ columns: string[]; values: unknown[][] }>;
  run: (sql: string, params?: unknown[]) => void;
  close: () => void;
};

export type MemoryDbHandle = {
  db: Db;
  /** sql.js-shaped adapter for legacy tests that insert rows between migrations. */
  sqlite: SqlJsCompatDatabase;
  close: () => void;
  applyMigrationsUpTo: (inclusiveFileName: string) => void;
  applyMigrationsFrom: (inclusiveFileName: string) => void;
  /** Increments on each D1 prepare() when query counting is enabled. */
  queryCounter: D1QueryCounter;
};

/**
 * Lets the event loop run (task CI1). Migrations, the library seed and the ~37 MB
 * demo seed run synchronously through node:sqlite. A file that chains several of
 * them without a macrotask turn starves vitest's worker RPC ("Timeout calling
 * onTaskUpdate" after 60 s) even though every test passes. Await this between
 * heavy synchronous steps.
 */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function assertFts5Available(): void {
  const probe = new DatabaseSync(":memory:");
  try {
    probe.exec("CREATE VIRTUAL TABLE fts_probe USING fts5(content)");
  } catch {
    throw new Error(
      "node:sqlite FTS5 is required for API tests (migration 0021). Use Node >= 22.23 (see .nvmrc) — /exec-daemon/node 22.14 lacks fts5.",
    );
  } finally {
    probe.close();
  }
}

function migrationFiles(): string[] {
  return readdirSync(drizzleDir)
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function applyMigrationFile(sqlite: DatabaseSync, fileName: string): void {
  const sql = readFileSync(join(drizzleDir, fileName), "utf8");
  sqlite.exec("BEGIN");
  try {
    // Wrangler applies each migration file atomically; splitting breaks JSON/FTS literals.
    sqlite.exec(sql);
    sqlite.exec("COMMIT");
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw new Error(`Migration ${fileName} failed: ${String(error)}`, { cause: error });
  }
}

function applySeedSqlFile(sqlite: DatabaseSync, filePath: string): void {
  const sql = readFileSync(filePath, "utf8");
  sqlite.exec("BEGIN");
  try {
    if (filePath.includes("05_search.sql")) {
      sqlite.exec(sql);
    } else {
      for (const statement of splitSqlStatements(sql)) {
        sqlite.exec(statement);
      }
    }
    sqlite.exec("COMMIT");
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw new Error(`Seed file ${filePath} failed: ${String(error)}`, { cause: error });
  }
}

function createSqlJsCompat(sqlite: DatabaseSync): SqlJsCompatDatabase {
  return {
    exec(sql: string) {
      const outputs: Array<{ columns: string[]; values: unknown[][] }> = [];
      for (const statement of splitSqlStatements(sql)) {
        const trimmed = statement.trim();
        if (!trimmed) {
          continue;
        }
        const upper = trimmed.replace(/\s+/g, " ").toUpperCase();
        if (
          upper.startsWith("INSERT") ||
          upper.startsWith("UPDATE") ||
          upper.startsWith("DELETE") ||
          upper.startsWith("CREATE") ||
          upper.startsWith("ALTER") ||
          upper.startsWith("DROP") ||
          upper.startsWith("PRAGMA")
        ) {
          sqlite.exec(trimmed);
          if (!upper.startsWith("SELECT")) {
            continue;
          }
        }
        if (upper.startsWith("SELECT") || upper.startsWith("WITH")) {
          const stmt = sqlite.prepare(trimmed);
          const rows = stmt.all() as Record<string, unknown>[];
          const columns =
            rows.length > 0 ? Object.keys(rows[0]!) : (stmt.columns?.().map((c) => c.name) ?? []);
          outputs.push({
            columns,
            values: rows.map((row) => columns.map((col) => row[col])),
          });
        } else {
          sqlite.exec(trimmed);
        }
      }
      return outputs;
    },
    run(sql: string, params: unknown[] = []) {
      const bound = params.map((value) =>
        value === undefined ? null : value,
      ) as (string | number | bigint | Uint8Array | null)[];
      sqlite.prepare(sql).run(...bound);
    },
    close() {
      sqlite.close();
    },
  };
}

function runLibrarySeed(sqlite: DatabaseSync): void {
  const ordered = [
    "00_wipe_legacy_dev.sql",
    "sql/01_lookups.sql",
    "sql/02_foods.sql",
    "sql/03_exercises.sql",
    "sql/04_templates.sql",
    "sql/05_search.sql",
    "sql/06_seed_version.sql",
    "07_post_wipe_dev.sql",
    "sql/09_starter_schedules.sql",
    "sql/05_search.sql",
  ];
  for (const rel of ordered) {
    const path = join(librarySeedDir, rel);
    applySeedSqlFile(sqlite, path);
  }
}

export async function createMemoryDb(options?: {
  foreignKeys?: boolean;
  librarySeed?: boolean;
  /** Apply only through this migration file name (inclusive) on first open. */
  through?: string;
}): Promise<MemoryDbHandle> {
  assertFts5Available();
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`PRAGMA foreign_keys = ${options?.foreignKeys === false ? "OFF" : "ON"}`);

  const files = migrationFiles();
  const applied = new Set<string>();

  const applyFile = (fileName: string) => {
    if (applied.has(fileName)) {
      return;
    }
    applyMigrationFile(sqlite, fileName);
    applied.add(fileName);
  };

  const through = options?.through;
  for (const file of files) {
    if (through && file.localeCompare(through, undefined, { numeric: true }) > 0) {
      break;
    }
    applyFile(file);
  }

  await yieldToEventLoop();
  if (options?.librarySeed) {
    runLibrarySeed(sqlite);
    await yieldToEventLoop();
  }

  return buildHandle(sqlite, files, applied);
}

/**
 * Opens a private, writable copy of a database file written by `VACUUM INTO`
 * (see seeded-db.ts). Every migration is already applied in the copy. The copy is
 * deleted on close, so tests never share rows with each other or with the template.
 */
export function openMemoryDbCopy(
  templatePath: string,
  options?: { foreignKeys?: boolean },
): MemoryDbHandle {
  assertFts5Available();
  // The pid in the name lets the startup sweep (tmp-sweep.ts) tell live dirs from leftovers.
  const dir = mkdtempSync(join(tmpdir(), `fitbud-test-db-${process.pid}-`));
  const copyPath = join(dir, "db.sqlite");
  copyFileSync(templatePath, copyPath);
  const sqlite = new DatabaseSync(copyPath);
  // Throwaway test copy: skip fsync/on-disk journal so it behaves like :memory: for speed.
  sqlite.exec("PRAGMA journal_mode = MEMORY");
  sqlite.exec("PRAGMA synchronous = OFF");
  sqlite.exec(`PRAGMA foreign_keys = ${options?.foreignKeys === false ? "OFF" : "ON"}`);
  const files = migrationFiles();
  const handle = buildHandle(sqlite, files, new Set(files));
  const closeDb = handle.close;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    openCopies.delete(close);
    try {
      closeDb();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  openCopies.add(close);
  return { ...handle, close, sqlite: { ...handle.sqlite, close } };
}

/** Close functions of copies from `openMemoryDbCopy` that a test has not closed yet. */
const openCopies = new Set<() => void>();

/** Closes and deletes every copy still open in this test file (safety net for tests that forget). */
export function closeOpenMemoryDbCopies(): void {
  for (const close of [...openCopies]) {
    try {
      close();
    } catch {
      // Already closed by the test through another path; the dir is removed either way.
    }
  }
}

function buildHandle(
  sqlite: DatabaseSync,
  files: string[],
  applied: Set<string>,
): MemoryDbHandle {
  const applyFile = (fileName: string) => {
    if (applied.has(fileName)) {
      return;
    }
    applyMigrationFile(sqlite, fileName);
    applied.add(fileName);
  };

  const queryCounter: D1QueryCounter = {
    count: 0,
    reset() {
      this.count = 0;
    },
  };
  const d1 = wrapD1WithQueryCounter(createD1Database(sqlite), queryCounter);
  const db = drizzle(d1, { schema }) as Db;

  const applyMigrationsUpTo = (inclusiveFileName: string) => {
    const endIdx = files.findIndex((f) => f === inclusiveFileName);
    if (endIdx < 0) {
      throw new Error(`Unknown migration file: ${inclusiveFileName}`);
    }
    for (let i = 0; i <= endIdx; i += 1) {
      applyFile(files[i]!);
    }
  };

  const applyMigrationsFrom = (inclusiveFileName: string) => {
    const startIdx = files.findIndex((f) => f === inclusiveFileName);
    if (startIdx < 0) {
      throw new Error(`Unknown migration file: ${inclusiveFileName}`);
    }
    for (let i = startIdx; i < files.length; i += 1) {
      applyFile(files[i]!);
    }
  };

  return {
    db,
    sqlite: createSqlJsCompat(sqlite),
    close: () => sqlite.close(),
    applyMigrationsUpTo,
    applyMigrationsFrom,
    queryCounter,
  };
}
