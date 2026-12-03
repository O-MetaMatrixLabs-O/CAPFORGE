import { describe, expect, it } from "vitest";
import {
  describeChain,
  filterRecords,
  hasFilters,
  isolationOf,
  NO_FILTERS,
  outcomeDetail,
  outcomeOf,
  parseAuditFilters,
} from "./audit";
import { baseName, first, formatDate, formatDuration, formatTime, plural, shortHash } from "./format";
import { isActive, LIVE_NAV, PLANNED_MODULES } from "./nav";
import {
  compareVersions,
  filterPackages,
  operationViews,
  schemaRows,
  sortPackages,
  summarizePackage,
} from "./packages";
import { PERMISSIONS, permissionInfo, worstTone } from "./permissions";
import { groupByArea, pillClass, STATUS_ORDER, statusCounts } from "./status";
import type { AuditRecordView, AuditView, PackageDetail, RegistryEntry } from "./types";

const record = (over: Partial<AuditRecordView> = {}): AuditRecordView => ({
  id: "audit_1",
  seq: 0,
  timestamp: "2026-12-03T08:43:54.123Z",
  principal: "rest:127.0.0.1",
  channel: "rest",
  source: "rest",
  operationId: "jq.eval",
  permissions: ["read"],
  decision: "allowed",
  approved: false,
  target: { name: "jq", executableSha256: "ab".repeat(32) },
  sandbox: { provider: "bwrap", isolated: true, network: false, seccomp: true },
  outcome: { ok: true, durationMs: 12 },
  ...over,
});

const entry = (over: Partial<RegistryEntry> = {}): RegistryEntry => ({
  name: "jq-capabilities",
  version: "0.1.0",
  description: "CAPFORGE capability package for jq",
  target: { name: "jq", version: "1.7", executableSha256: "cd".repeat(32), license: "MIT" },
  operations: [
    { id: "jq.eval", permissions: ["read"], requiresApproval: false, status: "verified" },
    { id: "jq.eval_to_artifact", permissions: ["write"], requiresApproval: true, status: "verified" },
  ],
  installedAt: "2026-12-03T08:00:00.000Z",
  path: "/x",
  validation: { passed: 2, total: 2 },
  ...over,
});

describe("permissions", () => {
  it("covers every class the server defines, with approval flags matching APPROVAL_REQUIRED_CLASSES", () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual(
      ["administrative", "destructive", "execute", "network", "read", "schema", "write"].sort(),
    );
    const gated = Object.entries(PERMISSIONS)
      .filter(([, v]) => v.needsApproval)
      .map(([k]) => k)
      .sort();
    expect(gated).toEqual(["administrative", "destructive", "network", "schema", "write"]);
  });
  it("never treats an unknown class as safe", () => {
    const info = permissionInfo("mystery");
    expect(info.label).toBe("mystery");
    expect(info.needsApproval).toBe(true);
    expect(info.tone).toBe("neutral");
  });
  it("picks the most severe tone", () => {
    expect(worstTone([])).toBe("ok");
    expect(worstTone(["read"])).toBe("ok");
    expect(worstTone(["read", "write"])).toBe("warn");
    expect(worstTone(["write", "destructive", "read"])).toBe("bad");
  });
});

describe("format", () => {
  it("formats times deterministically in UTC and tolerates junk", () => {
    expect(formatTime("2026-12-03T08:43:54.123Z")).toBe("2026-12-03 08:43:54 UTC");
    expect(formatTime(undefined)).toBe("—");
    expect(formatTime("not a date")).toBe("not a date");
    expect(formatDate("2026-12-03T08:43:54.123Z")).toBe("2026-12-03");
  });
  it("shortens hashes and durations", () => {
    expect(shortHash("a".repeat(64), 8)).toBe("aaaaaaaa…");
    expect(shortHash("abc", 8)).toBe("abc");
    expect(shortHash(undefined)).toBe("—");
    expect(formatDuration(0.4)).toBe("0 ms");
    expect(formatDuration(32)).toBe("32 ms");
    expect(formatDuration(1500)).toBe("1.50 s");
    expect(formatDuration(25_000)).toBe("25.0 s");
    expect(formatDuration(undefined)).toBe("—");
  });
  it("takes base names from POSIX and Windows paths", () => {
    expect(baseName("/home/u/.capforge/cli/audit/rest.jsonl")).toBe("rest.jsonl");
    expect(baseName("C:\\Users\\u\\.capforge\\cli\\audit\\rest.jsonl")).toBe("rest.jsonl");
    expect(baseName("C:\\Users\\u\\.capforge\\")).toBe(".capforge");
    expect(baseName("")).toBe("");
  });
  it("pluralises and reads query params", () => {
    expect(plural(1, "operation")).toBe("1 operation");
    expect(plural(0, "operation")).toBe("0 operations");
    expect(plural(2, "match", "matches")).toBe("2 matches");
    expect(first(["a", "b"])).toBe("a");
    expect(first(undefined)).toBe("");
  });
});

describe("packages", () => {
  it("summarises a package without inventing numbers", () => {
    const s = summarizePackage(entry());
    expect(s).toMatchObject({ operationCount: 2, verifiedCount: 2, gatedCount: 1, validationTone: "ok" });
    expect(s.classes).toEqual(["read", "write"]);
    expect(s.pin).toBe("cd".repeat(32));
  });
  it("does not call zero validation cases a pass, and flags failures", () => {
    expect(summarizePackage(entry({ validation: { passed: 0, total: 0 } })).validationTone).toBe("warn");
    expect(summarizePackage(entry({ validation: { passed: 1, total: 2 } })).validationTone).toBe("bad");
  });
  it("says so when the tool version is unknown", () => {
    const e = entry();
    e.target = { name: "jq", license: "MIT" };
    expect(summarizePackage(e).targetVersion).toBe("unknown version");
  });
  it("compares versions numerically", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.0", "1.0.1")).toBeLessThan(0);
  });
  it("sorts by name, newest version first", () => {
    const sorted = sortPackages([
      entry({ name: "b", version: "0.2.0" }),
      entry({ name: "a", version: "0.9.0" }),
      entry({ name: "a", version: "0.10.0" }),
    ]);
    expect(sorted.map((e) => `${e.name}@${e.version}`)).toEqual(["a@0.10.0", "a@0.9.0", "b@0.2.0"]);
  });
  it("searches name, description, tool and operation ids", () => {
    const all = [entry(), entry({ name: "sqlite3-capabilities", target: { name: "sqlite3", license: "x" } })];
    expect(filterPackages(all, "")).toHaveLength(2);
    expect(filterPackages(all, "SQLITE")).toHaveLength(1);
    expect(filterPackages(all, "eval_to_artifact")).toHaveLength(2);
    expect(filterPackages(all, "nothing-matches")).toHaveLength(0);
  });
  it("derives operation views and case states from the validation results", () => {
    const pkg = {
      capabilityMap: {
        operations: [
          { id: "a", permissions: ["read"] },
          { id: "b", permissions: ["write"] },
          { id: "c", permissions: ["read"] },
        ],
      },
      validation: {
        results: [
          { operationId: "a", passed: true },
          { operationId: "b", passed: true },
          { operationId: "b", passed: false },
        ],
      },
    } as unknown as PackageDetail;
    const views = operationViews(pkg);
    expect(views.map((v) => v.caseState)).toEqual(["all-pass", "some-fail", "none"]);
    expect(views.map((v) => v.tone)).toEqual(["ok", "warn", "ok"]);
    expect(views[1]?.casesPassed).toBe(1);
  });
  it("turns a JSON schema into rows, required first, and tolerates odd schemas", () => {
    const rows = schemaRows({
      properties: {
        z: { type: "string", description: "z field" },
        a: { type: ["string", "null"] },
        m: { enum: [1, 2] },
        q: {},
      },
      required: ["z"],
    });
    expect(rows.map((r) => [r.name, r.type, r.required])).toEqual([
      ["z", "string", true],
      ["a", "string | null", false],
      ["m", "enum", false],
      ["q", "any", false],
    ]);
    expect(rows[0]?.description).toBe("z field");
    expect(schemaRows({})).toEqual([]);
  });
});

describe("audit view helpers", () => {
  it("separates ok, failed and denied", () => {
    expect(outcomeOf(record())).toBe("ok");
    expect(outcomeOf(record({ outcome: { ok: false, errorCode: "TIMEOUT", durationMs: 1 } }))).toBe("failed");
    expect(outcomeOf(record({ decision: "denied", outcome: undefined, reason: "needs approval" }))).toBe("denied");
    expect(outcomeDetail(record({ decision: "denied", reason: "needs approval" }))).toBe("needs approval");
    expect(outcomeDetail(record({ outcome: { ok: false, errorCode: "TIMEOUT", durationMs: 1 } }))).toBe("TIMEOUT");
    expect(outcomeDetail(record())).toBe("");
  });
  it("reports isolation honestly", () => {
    expect(isolationOf(record())).toBe("isolated");
    expect(isolationOf(record({ sandbox: { provider: "none", isolated: false, network: true, seccomp: false } }))).toBe(
      "unsandboxed",
    );
    expect(isolationOf(record({ sandbox: undefined }))).toBe("not-run");
  });
  it("ignores unknown filter values from the query string", () => {
    expect(parseAuditFilters({ outcome: "bogus", permission: "<script>", source: ["mcp", "rest"] })).toEqual({
      ...NO_FILTERS,
      source: "mcp",
    });
    expect(parseAuditFilters({ q: "x".repeat(500) }).q).toHaveLength(100);
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, outcome: "ok" })).toBe(true);
  });
  it("filters records", () => {
    const rows = [
      record({ id: "1" }),
      record({ id: "2", operationId: "sqlite3.query", target: { name: "sqlite3" }, permissions: ["destructive"] }),
      record({ id: "3", decision: "denied", outcome: undefined, sandbox: undefined, source: "mcp" }),
    ];
    const ids = (f: Partial<typeof NO_FILTERS>) => filterRecords(rows, { ...NO_FILTERS, ...f }).map((r) => r.id);
    expect(ids({})).toEqual(["1", "2", "3"]);
    expect(ids({ q: "SQLITE" })).toEqual(["2"]);
    expect(ids({ outcome: "denied" })).toEqual(["3"]);
    expect(ids({ permission: "destructive" })).toEqual(["2"]);
    expect(ids({ isolation: "not-run" })).toEqual(["3"]);
    expect(ids({ source: "mcp" })).toEqual(["3"]);
    expect(ids({ outcome: "ok", source: "mcp" })).toEqual([]);
  });
});

describe("describeChain", () => {
  const src = (over = {}) => ({
    name: "rest" as const,
    path: "/a/rest.jsonl",
    exists: true,
    total: 2,
    chain: { valid: true },
    ...over,
  });
  const view = (over: Partial<AuditView> = {}): AuditView => ({
    total: 2,
    chain: { valid: true },
    sources: [src()],
    records: [],
    ...over,
  });
  it("is ok only when verified and non-empty", () => {
    expect(describeChain(view())).toMatchObject({ level: "ok", title: "Hash chain verified" });
    expect(describeChain(view({ total: 1, sources: [src({ total: 1 })] })).detail).toContain("1 record in 1 log");
  });
  it("shows an empty log as empty, not as verified", () => {
    expect(describeChain(view({ total: 0, sources: [src({ exists: false, total: 0 })] })).level).toBe("empty");
  });
  it("always shows a broken chain as bad, with where", () => {
    const s = describeChain(view({ chain: { valid: false, brokenAt: 3, source: "mcp" } }));
    expect(s.level).toBe("bad");
    expect(s.detail).toContain("mcp.jsonl");
    expect(s.detail).toContain("#3");
  });
  it("shows an unreadable log as bad even with zero records", () => {
    const s = describeChain(
      view({ total: 0, chain: { valid: false }, sources: [src({ total: 0, error: "Unexpected token" })] }),
    );
    expect(s.level).toBe("bad");
    expect(s.title).toBe("Audit log unreadable");
  });
});

describe("status and nav", () => {
  const doc = {
    updated: "2026-12-03",
    items: [
      { area: "A", feature: "1", status: "Verified", where: "x" },
      { area: "B", feature: "2", status: "Planned", where: "x" },
      { area: "A", feature: "3", status: "Verified", where: "x" },
    ],
  };
  it("counts and groups", () => {
    expect(statusCounts(doc)).toEqual([
      { status: "Verified", n: 2 },
      { status: "Planned", n: 1 },
    ]);
    expect(groupByArea(doc).map((g) => [g.area, g.items.length])).toEqual([
      ["A", 2],
      ["B", 1],
    ]);
    expect(STATUS_ORDER[0]).toBe("Verified");
    expect(pillClass("In development")).toBe("pill pill-in-development");
  });
  it("highlights the right nav entry", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/", "/packages")).toBe(false);
    expect(isActive("/packages", "/packages/jq-capabilities")).toBe(true);
    expect(isActive("/packages", "/packagesx")).toBe(false);
  });
  it("links only live pages; planned modules are never links", () => {
    expect(LIVE_NAV.map((n) => n.href)).toEqual(["/", "/packages", "/activity", "/status"]);
    expect(PLANNED_MODULES.length).toBeGreaterThan(0);
  });
});
