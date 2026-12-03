/**
 * Seed a throwaway workspace with a small real SQLite database for validation and MCP tests.
 * Invokes the installed sqlite3 CLI (not a bundled copy).
 */
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEMO_DB = "demo.db";

export const SEED_SQL = `
CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0
);
INSERT INTO items (id, name, qty) VALUES (1, 'apple', 10), (2, 'banana', 5);
CREATE TABLE doomed (
  id INTEGER PRIMARY KEY,
  note TEXT
);
INSERT INTO doomed (id, note) VALUES (1, 'throwaway');
`.trim();

/** Create `<workspaceDir>/<fileName>` from the seed SQL. `executable` defaults to `sqlite3` on PATH; pass a pinned path to use that binary. */
export async function seedSqliteWorkspace(
  workspaceDir: string,
  fileName = DEMO_DB,
  executable = "sqlite3",
): Promise<string> {
  await mkdir(workspaceDir, { recursive: true });
  const db = join(workspaceDir, fileName);
  await execFileAsync(executable, ["-batch", "-bail", db, SEED_SQL], { timeout: 5_000 });
  return fileName;
}
