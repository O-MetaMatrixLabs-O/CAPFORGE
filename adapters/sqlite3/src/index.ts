/**
 * sqlite3 adapter profile. Declarative: operation templates, probes, excluded options, validation
 * cases and known limitations. Operations are offered only when inspection observes the flags they
 * require in `sqlite3 -help`. Runtime guards (workspace path confinement, fail-closed SQL
 * classification) are enforced by the harness, not just by permission labels.
 */
import { AdapterProfile } from "@capforge/capability-spec";

const limits = {
  timeoutMs: 5_000,
  maxOutputBytes: 1024 * 1024,
  maxMemoryBytes: 512 * 1024 * 1024,
  cpuSeconds: 5,
  maxInputBytes: 64 * 1024,
};

const databaseInput = {
  type: "string",
  minLength: 1,
  maxLength: 256,
  description:
    "Relative path of a database file inside the CAPFORGE workspace. Absolute paths, URI names, and traversal are rejected.",
};

const sqlInput = {
  type: "string",
  minLength: 1,
  maxLength: 16384,
  description: "A single SQL statement. Multi-statement input, dot-commands, ATTACH, and load_extension are rejected.",
};

const jsonResults = {
  type: "object",
  properties: { results: { type: "array" } },
  required: ["results"],
  additionalProperties: false,
};

const jsonOk = {
  type: "object",
  properties: { ok: { const: true }, results: { type: "array" } },
  required: ["ok"],
  additionalProperties: false,
};

const commonFailures = [
  { code: "INVALID_INPUT", description: "Input failed schema validation." },
  { code: "PROCESS_FAILED", description: "sqlite3 exited non-zero." },
  { code: "TIMEOUT", description: "Execution exceeded the operation time limit and was killed." },
  { code: "OUTPUT_LIMIT", description: "sqlite3 produced more output than the operation allows." },
  { code: "APPROVAL_REQUIRED", description: "Operation requires explicit approval." },
  { code: "NOT_GRANTED", description: "Caller is not authorized for this operation." },
  { code: "PERMISSION_CLASS_DENIED", description: "The operation's permission class is not allowed by policy." },
  { code: "TARGET_INTEGRITY", description: "The sqlite3 executable no longer matches the pinned sha256." },
  {
    code: "SQL_REJECTED",
    description:
      "CAPFORGE policy refused the statement (multi-statement, dot-command, ATTACH, blocked function, unclassifiable, or its plan is not read-only). The message says why.",
  },
  {
    code: "SQL_ERROR",
    description: "SQLite itself could not prepare the statement (syntax error, unknown table or column).",
  },
  {
    code: "SQL_CLASS_DENIED",
    description: "The statement's classified permission class is not allowed on this operation.",
  },
  {
    code: "PATH_DENIED",
    description: "The database path is outside the allow-listed workspace, is a symlink, or is otherwise unsafe.",
  },
  { code: "WORKSPACE_REQUIRED", description: "The harness has no workspace directory configured." },
];

const readFlags = ["-batch", "-bail", "-readonly", "-safe", "-nofollow", "-json"];
const writeFlags = ["-batch", "-bail", "-safe", "-nofollow", "-json"];

export const sqlite3Profile: AdapterProfile = AdapterProfile.parse({
  id: "capforge.adapters.sqlite3",
  version: "0.1.1",
  target: {
    name: "sqlite3",
    command: "sqlite3",
    license:
      "public domain (upstream); Debian/Ubuntu packaging of the CLI is GPL-2+. CAPFORGE invokes the installed binary and does not redistribute it.",
    homepage: "https://www.sqlite.org/",
    versionRange: ">=3.42 <4",
  },
  probes: {
    version: { args: ["-version"], pattern: "^(\\d+\\.\\d+\\.\\d+)" },
    help: { args: ["-help"] },
    additional: [
      {
        id: "dot-commands",
        args: ["-batch", "-bail", "-safe", ":memory:", ".help"],
        summary: "sqlite3 dot-command inventory from `.help`",
      },
    ],
  },
  operations: [
    {
      id: "sqlite3.version",
      title: "sqlite3 version",
      description: "Report the version of the pinned sqlite3 executable.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: ["-version"],
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: { value: { type: "string" } },
        required: ["value"],
        additionalProperties: false,
      },
      execution: {
        kind: "cli",
        argv: [{ kind: "literal", value: "-version" }],
        stdin: { mode: "none" },
        result: { mode: "text", capture: "^(\\d+\\.\\d+\\.\\d+)" },
        limits,
      },
      failureModes: commonFailures,
    },
    {
      id: "sqlite3.list_tables",
      title: "List tables and views",
      description:
        "Return user tables and views from sqlite_schema. The database is opened read-only with -readonly, -safe, and -nofollow.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: readFlags,
      input: {
        type: "object",
        properties: { database: databaseInput },
        required: ["database"],
        additionalProperties: false,
      },
      output: jsonResults,
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "-batch" },
          { kind: "literal", value: "-bail" },
          { kind: "literal", value: "-readonly" },
          { kind: "literal", value: "-safe" },
          { kind: "literal", value: "-nofollow" },
          { kind: "literal", value: "-json" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "database" },
          {
            kind: "literal",
            value:
              "SELECT name, type FROM sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
          },
        ],
        stdin: { mode: "none" },
        result: { mode: "json", empty: "results-empty" },
        limits,
        guards: { workspacePath: { input: "database", mustExist: true } },
      },
      failureModes: commonFailures,
    },
    {
      id: "sqlite3.table_info",
      title: "Table schema",
      description:
        "Return PRAGMA table_info for a named table. The table name must be a simple identifier and is interpolated as a quoted SQL identifier, not as raw SQL. The database is opened read-only.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: readFlags,
      input: {
        type: "object",
        properties: {
          database: databaseInput,
          table: {
            type: "string",
            pattern: "^[A-Za-z_][A-Za-z0-9_]*$",
            maxLength: 128,
            description: "Unqualified table name (identifier only).",
          },
        },
        required: ["database", "table"],
        additionalProperties: false,
      },
      output: jsonResults,
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "-batch" },
          { kind: "literal", value: "-bail" },
          { kind: "literal", value: "-readonly" },
          { kind: "literal", value: "-safe" },
          { kind: "literal", value: "-nofollow" },
          { kind: "literal", value: "-json" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "database" },
          { kind: "sql-ident", name: "table", template: "PRAGMA table_info({})" },
        ],
        stdin: { mode: "none" },
        result: { mode: "json", empty: "results-empty" },
        limits,
        guards: { workspacePath: { input: "database", mustExist: true } },
      },
      failureModes: commonFailures,
    },
    {
      id: "sqlite3.query",
      title: "Read-only SQL query",
      description:
        "Run a single read-only SQL statement (SELECT, VALUES, read PRAGMA, or EXPLAIN). The database is opened with -readonly (SQLITE_OPEN_READONLY). Statements classified as write, schema, or destructive are rejected before sqlite3 is invoked.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: [...readFlags, "-cmd"],
      input: {
        type: "object",
        properties: { database: databaseInput, sql: sqlInput },
        required: ["database", "sql"],
        additionalProperties: false,
      },
      output: jsonResults,
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "-batch" },
          { kind: "literal", value: "-bail" },
          { kind: "literal", value: "-readonly" },
          { kind: "literal", value: "-safe" },
          { kind: "literal", value: "-nofollow" },
          { kind: "literal", value: "-json" },
          // No SQL in -cmd: with -bail, sqlite3 3.54 runs the first -cmd statement and then silently skips the
          // statement argument (exit 0, empty output). Read-only enforcement is -readonly (SQLITE_OPEN_READONLY).
          // EXPLAIN output is a plain table in the sqlite3 shell unless this is off; with it off, -json applies.
          { kind: "literal", value: "-cmd" },
          { kind: "literal", value: ".explain off" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "database" },
          { kind: "input", name: "sql" },
        ],
        stdin: { mode: "none" },
        result: { mode: "json", empty: "results-empty" },
        limits,
        guards: {
          workspacePath: { input: "database", mustExist: true },
          sql: { input: "sql", allowedClasses: ["read"] },
        },
      },
      failureModes: commonFailures,
    },
    {
      id: "sqlite3.execute",
      title: "Write SQL (INSERT / UPDATE with WHERE / DELETE with WHERE)",
      description:
        "Run a single data-changing statement whose classified class is write. DELETE or UPDATE without a WHERE clause is classified as destructive and is rejected here. Requires approval.",
      permissions: ["write"],
      sideEffects: ["Modifies rows in the workspace database file."],
      requiresApproval: true,
      requiresOptions: writeFlags,
      input: {
        type: "object",
        properties: { database: databaseInput, sql: sqlInput },
        required: ["database", "sql"],
        additionalProperties: false,
      },
      output: jsonOk,
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "-batch" },
          { kind: "literal", value: "-bail" },
          { kind: "literal", value: "-safe" },
          { kind: "literal", value: "-nofollow" },
          { kind: "literal", value: "-json" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "database" },
          { kind: "input", name: "sql" },
        ],
        stdin: { mode: "none" },
        result: { mode: "json", empty: "ok" },
        limits,
        guards: {
          workspacePath: { input: "database", mustExist: true },
          sql: { input: "sql", allowedClasses: ["write"] },
        },
      },
      failureModes: commonFailures,
    },
    {
      id: "sqlite3.schema_change",
      title: "Schema change (CREATE / ALTER)",
      description:
        "Run a single CREATE TABLE/INDEX/VIEW or ALTER statement. CREATE TRIGGER, CREATE VIRTUAL TABLE, and DROP are rejected. A new database file may be created inside the workspace. Requires approval.",
      permissions: ["schema"],
      sideEffects: ["Creates or alters schema objects; may create a new database file in the workspace."],
      requiresApproval: true,
      requiresOptions: writeFlags,
      input: {
        type: "object",
        properties: { database: databaseInput, sql: sqlInput },
        required: ["database", "sql"],
        additionalProperties: false,
      },
      output: jsonOk,
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "-batch" },
          { kind: "literal", value: "-bail" },
          { kind: "literal", value: "-safe" },
          { kind: "literal", value: "-nofollow" },
          { kind: "literal", value: "-json" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "database" },
          { kind: "input", name: "sql" },
        ],
        stdin: { mode: "none" },
        result: { mode: "json", empty: "ok" },
        limits,
        guards: {
          workspacePath: { input: "database", mustExist: false },
          sql: { input: "sql", allowedClasses: ["schema"] },
        },
      },
      failureModes: commonFailures,
    },
    {
      id: "sqlite3.destructive",
      title: "Destructive SQL (DROP, DELETE/UPDATE without WHERE)",
      description:
        "Run a single destructive statement: DROP, or DELETE/UPDATE with no WHERE clause. Hidden unless granted; requires an explicit approval token. VACUUM INTO is rejected (destination path confinement is not implemented). Intended only for throwaway workspace copies.",
      permissions: ["destructive"],
      sideEffects: ["Deletes rows or drops schema objects in the workspace database file."],
      requiresApproval: true,
      requiresOptions: writeFlags,
      input: {
        type: "object",
        properties: { database: databaseInput, sql: sqlInput },
        required: ["database", "sql"],
        additionalProperties: false,
      },
      output: jsonOk,
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "-batch" },
          { kind: "literal", value: "-bail" },
          { kind: "literal", value: "-safe" },
          { kind: "literal", value: "-nofollow" },
          { kind: "literal", value: "-json" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "database" },
          { kind: "input", name: "sql" },
        ],
        stdin: { mode: "none" },
        result: { mode: "json", empty: "ok" },
        limits,
        guards: {
          workspacePath: { input: "database", mustExist: true },
          sql: { input: "sql", allowedClasses: ["destructive"] },
        },
      },
      failureModes: commonFailures,
    },
  ],
  excludedOptions: {
    "-init": "Would run an operator-supplied SQL file before the statement; arbitrary file execution.",
    "-cmd":
      "User-supplied -cmd is not exposed. The query operation uses only a harness-controlled dot-command (-cmd '.explain off'); no SQL is passed through -cmd (sqlite3 3.54 with -bail skips the statement after a SQL -cmd).",
    "-A": "Archive mode can read and write arbitrary files.",
    "-append": "Opens a database appended to an arbitrary file.",
    "-deserialize": "Loads an arbitrary serialized image.",
    "-interactive": "Interactive I/O is not an agent operation.",
    "-unsafe-testing": "Enables unsafe commands and modes.",
    "-nonce": "Safe-mode escape nonce would undermine -safe.",
    "-lookaside": "Memory-tuning flag, not a capability.",
    "-pagecache": "Memory-tuning flag, not a capability.",
    "-mmap": "Memory-tuning flag, not a capability.",
    "-memtrace": "Diagnostic tracing, not a capability.",
    "-pcachetrace": "Diagnostic tracing, not a capability.",
    "-stats": "Diagnostic tracing, not a capability.",
    "-maxsize": "Applies to --deserialize only.",
    "-no-rowid-in-view": "Obscure sqlite3_config toggle, not a capability.",
  },
  cases: [
    {
      name: "version reported",
      operationId: "sqlite3.version",
      input: {},
      expect: { outcome: "ok", matches: { value: "^\\d+\\.\\d+\\.\\d+" } },
    },
    {
      name: "list tables from seed database",
      operationId: "sqlite3.list_tables",
      input: { database: "demo.db" },
      expect: {
        outcome: "ok",
        output: {
          results: [
            { name: "doomed", type: "table" },
            { name: "items", type: "table" },
          ],
        },
      },
    },
    {
      name: "table_info for items",
      operationId: "sqlite3.table_info",
      input: { database: "demo.db", table: "items" },
      expect: {
        outcome: "ok",
        output: {
          results: [
            { cid: 0, name: "id", type: "INTEGER", notnull: 0, dflt_value: null, pk: 1 },
            { cid: 1, name: "name", type: "TEXT", notnull: 1, dflt_value: null, pk: 0 },
            { cid: 2, name: "qty", type: "INTEGER", notnull: 1, dflt_value: "0", pk: 0 },
          ],
        },
      },
    },
    {
      name: "read-only select",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: "SELECT name, qty FROM items WHERE id = 1" },
      expect: { outcome: "ok", output: { results: [{ name: "apple", qty: 10 }] } },
    },
    {
      name: "query rejects INSERT",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: "INSERT INTO items(name, qty) VALUES ('pear', 1)" },
      expect: { outcome: "error", code: "SQL_CLASS_DENIED" },
    },
    {
      name: "query rejects multi-statement",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: "SELECT 1; SELECT 2" },
      expect: { outcome: "error", code: "SQL_REJECTED" },
    },
    {
      name: "query rejects ATTACH",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: "ATTACH ':memory:' AS other" },
      expect: { outcome: "error", code: "SQL_REJECTED" },
    },
    {
      name: "query rejects dot-command",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: ".shell id" },
      expect: { outcome: "error", code: "SQL_REJECTED" },
    },
    {
      name: "query rejects load_extension",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: "SELECT load_extension('evil')" },
      expect: { outcome: "error", code: "SQL_REJECTED" },
    },
    {
      name: "path traversal rejected",
      operationId: "sqlite3.query",
      input: { database: "../escape.db", sql: "SELECT 1" },
      expect: { outcome: "error", code: "PATH_DENIED" },
    },
    {
      name: "write requires approval",
      operationId: "sqlite3.execute",
      input: { database: "demo.db", sql: "INSERT INTO items(name, qty) VALUES ('cherry', 3)" },
      expect: { outcome: "error", code: "APPROVAL_REQUIRED" },
    },
    {
      name: "approved insert",
      operationId: "sqlite3.execute",
      approved: true,
      input: { database: "demo.db", sql: "INSERT INTO items(id, name, qty) VALUES (3, 'cherry', 3)" },
      expect: { outcome: "ok", output: { ok: true } },
    },
    {
      name: "inserted row is visible",
      operationId: "sqlite3.query",
      input: { database: "demo.db", sql: "SELECT name FROM items WHERE id = 3" },
      expect: { outcome: "ok", output: { results: [{ name: "cherry" }] } },
    },
    {
      name: "execute rejects DELETE without WHERE",
      operationId: "sqlite3.execute",
      approved: true,
      input: { database: "demo.db", sql: "DELETE FROM items" },
      expect: { outcome: "error", code: "SQL_CLASS_DENIED" },
    },
    {
      name: "schema change requires approval",
      operationId: "sqlite3.schema_change",
      input: { database: "demo.db", sql: "CREATE TABLE extras(id INTEGER PRIMARY KEY, note TEXT)" },
      expect: { outcome: "error", code: "APPROVAL_REQUIRED" },
    },
    {
      name: "approved create table",
      operationId: "sqlite3.schema_change",
      approved: true,
      input: { database: "demo.db", sql: "CREATE TABLE extras(id INTEGER PRIMARY KEY, note TEXT)" },
      expect: { outcome: "ok", output: { ok: true } },
    },
    {
      name: "destructive requires approval",
      operationId: "sqlite3.destructive",
      input: { database: "demo.db", sql: "DELETE FROM doomed" },
      expect: { outcome: "error", code: "APPROVAL_REQUIRED" },
    },
  ],
  limitations: [
    "The adapter profile (operations, input contracts, permission classes, validation cases, PRAGMA allowlist, and excluded options) is hand-written. Inspection derives the CLI option inventory, version, and `.help` dot-command list, and gates each operation on observed flags. Automatic profile generation remains Planned.",
    "SQL classification uses a comment/string-aware lexer plus SQLite's own parser via EXPLAIN opcodes (node:sqlite, with a CLI fallback). It is fail-closed but not a complete formal verifier. DELETE/UPDATE are distinguished by a syntactic WHERE clause: `DELETE FROM t WHERE 1=1` is classified as write, not destructive.",
    "VACUUM INTO is rejected (destination path confinement is not implemented). Plain VACUUM is classified as administrative and is not exposed. CREATE TRIGGER, CREATE VIRTUAL TABLE, transaction control, ATTACH/DETACH, and load_extension are rejected.",
    "Database paths are confined to an allow-listed workspace directory (relative safe segments, no symlinks, -nofollow). That guard is mandatory for every database operation: on Linux the OS sandbox only mounts the workspace when the operation needs it, and the path guard is the only confinement when the sandbox is off or on Windows and macOS.",
    "Read operations open the database with -readonly (SQLITE_OPEN_READONLY), -safe, and -nofollow. This is defense in depth on top of classification.",
    "CAPFORGE invokes the installed sqlite3 CLI. Upstream SQLite is public domain; Debian/Ubuntu packaging of the sqlite3 package is GPL-2+. The binary is not bundled or redistributed.",
    "On 64-bit Linux the default OS sandbox (bubblewrap, ADR-0013) runs sqlite3 in an empty root with no network, no home directory and no shell; the workspace is mounted only for database operations (read-only unless the operation is write, schema, administrative or destructive). There is no OS sandbox yet on Windows or macOS; those hosts, and Linux with `--no-sandbox`, run the tool unisolated and every such call is audited as not isolated.",
  ],
});

export { DEMO_DB, SEED_SQL, seedSqliteWorkspace } from "./seed.ts";
