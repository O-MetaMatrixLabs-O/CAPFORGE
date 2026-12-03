# 0012. Fail-closed SQL statement classification

- Status: Accepted
- Date: 2026-12-02
- Deciders: CAPFORGE founding engineering (sqlite3 adapter, M2 / HAR-1)

## Context

The sqlite3 adapter exposes caller-supplied SQL to a real database file. Permission labels on operations
(`sqlite3.query` is `read`, `sqlite3.destructive` is `destructive`) are not sufficient: a read operation
must not run `INSERT`, a write operation must not run `DROP`, and multi-statement payloads must not
smuggle a second command after a benign `SELECT`. SQLite's CLI will execute every statement in a
single argv element (`SELECT 1; SELECT 2`), and `node:sqlite`'s `prepare()` silently keeps only the
first statement (`sourceSQL === "SELECT 1;"`), so leftover detection cannot be left to the binding.

`node:sqlite` on Node 24 does not expose `sqlite3_stmt_readonly`. Regex-only classification is too
brittle against comments, string literals, and `WITH` prefixes.

## Decision

Classify every caller-supplied statement in the harness *before* spawn, fail closed, in this order:

1. **Lexer** (comment- and string-aware): reject empty input, sqlite3 dot-commands (`.shell`,
   `.system`, …), multiple statements (including leftover empty statements such as `SELECT 1;;`),
   `ATTACH`/`DETACH`, transaction control, `load_extension` / file I/O functions, unparseable
   `WITH` prefixes, and `CREATE TRIGGER` / `CREATE VIRTUAL TABLE`.
2. **Keyword and syntactic shape**: `SELECT`/`VALUES`/allow-listed read `PRAGMA` → `read`;
   `INSERT`/`REPLACE`/`DELETE` or `UPDATE` *with* a `WHERE` clause → `write`; `CREATE TABLE/INDEX/VIEW`
   and `ALTER` → `schema`; `DELETE`/`UPDATE` *without* `WHERE`, and `DROP` → `destructive`;
   plain `VACUUM` → `administrative` (not exposed). `VACUUM INTO` is rejected until destination
   path confinement is implemented. `PRAGMA` assignment and unknown pragmas are rejected.
3. **SQLite's own parser/planner** via `EXPLAIN` opcodes, using `node:sqlite` when available and the
   pinned `sqlite3` CLI (`-readonly -safe -nofollow -json`, `.explain off`) otherwise. A statement
   classified as `read` is rejected if the plan can modify anything but the statement's own temporary
   structures: schema, root-page, file-level, virtual-table-update and trigger-program opcodes
   (`OpenWrite`, `Clear`, `Destroy`, `CreateBtree`, `Vacuum`, `Program`, …) are always violations, a
   `Transaction` with a write flag is a violation, and the cursor-writing opcodes (`Insert`, `IdxInsert`,
   `Delete`, `IdxDelete`, `NewRowid`) are violations unless their cursor was opened by the plan itself as an
   ephemeral b-tree (`OpenEphemeral`, `OpenAutoindex`, or `OpenDup` of one). A cursor number that is also opened
   by a persistent `Open*` opcode is not trusted. This is what lets `SELECT DISTINCT … ORDER BY`, window
   functions, recursive CTEs and `IN (subquery)` through (SQLite implements them with ephemeral b-trees)
   without weakening the guarantee; it is unit-tested on synthetic plans and by the permanent corpus
   (`tests/helpers/sql-corpus.ts`) against the real binary, with a byte-identical-database assertion. A `write`
   is rejected if the plan contains schema/destructive opcodes (`Destroy`, `DropTable`, `CreateBtree`, `Vacuum`, …).

Failures carry a code: `SQL_REJECTED` (CAPFORGE policy; the message says why and what to do instead) or
`SQL_ERROR` (SQLite could not prepare the statement: syntax error, unknown table or column). `PRAGMA` setter
forms (`PRAGMA x = v` and `PRAGMA x(v)` for pragmas that do not take an argument when reading) are rejected.

The classified class must be in the operation's `execution.guards.sql.allowedClasses`. Read
operations additionally open the database with `-readonly` (an earlier `-cmd "PRAGMA query_only=ON"` was removed: sqlite3 3.54 with `-bail` silently skips the statement after a SQL `-cmd`).

A new permission class, `schema`, is added to the Capability Specification so CREATE/ALTER is
distinct from row `write` and from `destructive` DROP. It requires approval, like `write`.

Database paths are a separate guard (`workspacePath`): relative safe segments only, resolved inside
an allow-listed workspace, no symlinks, plus `-nofollow` at the CLI.

## Alternatives considered

- **Regex-only classification.** Rejected: comments, quoted semicolons, and CTE prefixes defeat it;
  the mandate requires SQLite's own parsing where possible.
- **Rely on `sqlite3_stmt_readonly` via `node:sqlite`.** The binding does not expose the flag, and
  even if it did, it cannot distinguish write / schema / destructive.
- **Depend on `better-sqlite3` or a native addon** just for `readonly`. Extra compiled dependency;
  ADR-0004 already prefers `node:sqlite` when a process-local SQLite is needed.
- **Open every database read-only and skip classification.** Would block legitimate writes; does not
  address class separation on write/schema/destructive operations.
- **Allow `VACUUM INTO` as destructive** without rewriting the destination path. Rejected: the
  process sandbox does not confine filesystem writes, so an absolute destination would escape the
  workspace. Deferred until destination confinement exists.

## Consequences

- Classification is fail-closed: unknown keywords, EXPLAIN failures (including missing tables), and
  opcode/keyword disagreement all reject the statement (missing tables are reported as `SQL_ERROR`). Callers must point query/write operations at
  a database that already contains the referenced schema.
- `DELETE FROM t WHERE 1=1` is classified as `write` (a `WHERE` clause is present). That limitation
  is documented; semantic "touches every row" detection is out of scope.
- `node:sqlite` availability differs by Node line; the CLI fallback keeps CI green on Node 22 and 24.
- The sqlite3 adapter profile remains hand-written; inspection only gates operations on observed
  flags. Automatic profile generation is still Planned (HAR-2 / M2).
