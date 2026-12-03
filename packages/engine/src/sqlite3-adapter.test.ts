import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedSqliteWorkspace, sqlite3Profile } from "@capforge/adapter-sqlite3";
import { describe, expect, it } from "vitest";
import { forgeLocalCli } from "./forge.ts";
import { inspectLocalCli, parseHelpOptions } from "./inspect.ts";
import { intakeLocalCli } from "./intake.ts";
import { synthesizeCapabilityMap } from "./synthesize.ts";

describe("sqlite3-style help parsing", () => {
  it("parses single-dash long options such as -readonly and -cmd", () => {
    const help = [
      "Usage: sqlite3 [OPTIONS] [FILENAME [SQL]]",
      "   -readonly            open the database read-only",
      "   -cmd COMMAND         run COMMAND before reading stdin",
      "   -safe                enable safe-mode",
      "   -version             show SQLite version",
    ].join("\n");
    const { options } = parseHelpOptions(help, "ev:help");
    expect(options.map((o) => o.short)).toEqual(["-readonly", "-cmd", "-safe", "-version"]);
    expect(options.find((o) => o.short === "-cmd")?.argument).toBe("COMMAND");
  });
});

describe("inspection + synthesis against real sqlite3", () => {
  it("observes version, required flags, and dot-command evidence", async () => {
    const target = await intakeLocalCli({ kind: "local-cli", command: "sqlite3" });
    const report = await inspectLocalCli(target, sqlite3Profile);
    expect(report.version).toMatch(/^3\.(4[2-9]|[5-9]\d*|\d{3,})\./);
    const flags = new Set(report.observedOptions.map((o) => o.short ?? o.long));
    for (const required of [
      "-version",
      "-help",
      "-readonly",
      "-safe",
      "-batch",
      "-json",
      "-nofollow",
      "-bail",
      "-cmd",
    ]) {
      expect(flags.has(required), `missing observed option ${required}`).toBe(true);
    }
    const dots = report.evidence.find((e) => e.id === "ev:dot-commands");
    expect(dots?.kind).toBe("observed");
    expect(dots?.excerpt).toMatch(/\.shell /);
    expect(dots?.excerpt).toMatch(/\.system /);
    expect(dots?.source.argv).toContain(".help");

    const map = synthesizeCapabilityMap(report, sqlite3Profile);
    expect(map.operations.map((o) => o.id).sort()).toEqual([
      "sqlite3.destructive",
      "sqlite3.execute",
      "sqlite3.list_tables",
      "sqlite3.query",
      "sqlite3.schema_change",
      "sqlite3.table_info",
      "sqlite3.version",
    ]);
    expect(map.operations.find((o) => o.id === "sqlite3.query")?.evidence).toContain("ev:dot-commands");
  });
});

describe("argv safety", () => {
  it("passes no SQL through -cmd (sqlite3 3.54 with -bail silently skips the statement after a SQL -cmd)", () => {
    for (const op of sqlite3Profile.operations) {
      if (op.execution.kind !== "cli") continue;
      const argv = op.execution.argv;
      argv.forEach((a, i) => {
        if (a.kind === "literal" && a.value === "-cmd") {
          const next = argv[i + 1];
          expect(next?.kind === "literal" && next.value.startsWith("."), `${op.id}: -cmd must be a dot-command`).toBe(
            true,
          );
        }
      });
    }
  });
});

describe("validation against real sqlite3", () => {
  it("forges a package and promotes operations whose cases pass", async () => {
    const workspaceDir = await mkdtemp(join(tmpdir(), "capforge-sqlite3-val-"));
    const outDir = await mkdtemp(join(tmpdir(), "capforge-sqlite3-pkg-"));
    const { map, report, pkg } = await forgeLocalCli(sqlite3Profile, {
      outDir,
      workspaceDir,
      prepareWorkspace: seedSqliteWorkspace,
    });
    expect(
      report.summary.failed,
      JSON.stringify(
        report.results.filter((r) => !r.passed),
        null,
        2,
      ),
    ).toBe(0);
    expect(report.summary.passed).toBe(sqlite3Profile.cases.length);
    expect(map.operations.every((o) => o.status === "verified")).toBe(true);
    expect(pkg?.manifest.files.capabilityMap).toBe("capability-map.json");
  });

  it("does not promote an operation when a required option was not observed", async () => {
    const target = await intakeLocalCli({ kind: "local-cli", command: "sqlite3" });
    const report = await inspectLocalCli(target, sqlite3Profile);
    const stripped = {
      ...report,
      observedOptions: report.observedOptions.filter((o) => o.short !== "-readonly"),
    };
    const inferred = synthesizeCapabilityMap(stripped, sqlite3Profile);
    expect(inferred.operations.map((o) => o.id)).not.toContain("sqlite3.query");
    expect(inferred.notExposed.find((n) => n.feature === "sqlite3.query")?.status).toBe("unsupported");
  });
});
