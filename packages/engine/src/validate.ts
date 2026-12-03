/**
 * Validation: execute the profile's validation cases against the REAL target through the shared harness,
 * then promote operations whose cases all pass from "inferred" to "verified".
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  CapabilityMap,
  type Evidence,
  SPEC_VERSION,
  type ValidationCase,
  type ValidationCaseResult,
  ValidationReport,
} from "@capforge/capability-spec";
import { MemoryAuditLog } from "./audit.ts";
import { Harness } from "./harness.ts";
import { Policy } from "./policy.ts";
import { canonicalJson, nowIso, sha256 } from "./util.ts";

export interface ValidationOptions {
  /** Allow-listed directory for workspace-path guards (sqlite3 databases, etc.). */
  workspaceDir?: string;
}

export async function runValidation(
  map: CapabilityMap,
  cases: readonly ValidationCase[],
  opts: ValidationOptions = {},
): Promise<ValidationReport> {
  const artifactDir = await mkdtemp(join(tmpdir(), "capforge-validate-"));
  try {
    // Validation may exercise read/write/schema/execute/destructive (destructive cases in a
    // profile should assert APPROVAL_REQUIRED, or run only against a throwaway workspace copy).
    // Administrative operations stay out of the default policy.
    const policy = new Policy({
      grants: "*",
      allowedPermissions: ["read", "write", "execute", "schema", "destructive"],
    });
    const harness = new Harness({
      map,
      policy,
      audit: new MemoryAuditLog(),
      artifactDir,
      ...(opts.workspaceDir ? { workspaceDir: opts.workspaceDir } : {}),
    });
    const results: ValidationCaseResult[] = [];
    for (const c of cases) {
      const t0 = performance.now();
      if (!map.operations.some((o) => o.id === c.operationId)) {
        results.push({
          name: c.name,
          operationId: c.operationId,
          passed: false,
          durationMs: 0,
          detail: "operation not present in capability map",
        });
        continue;
      }
      const res = await harness.invoke(c.operationId, c.input, {
        principal: "capforge:validator",
        channel: "validation",
        approved: c.approved,
      });
      let passed: boolean;
      let detail: string | undefined;
      if (c.expect.outcome === "ok") {
        const actual = res.ok ? res.output : undefined;
        const { output: expected, matches } = c.expect;
        passed =
          res.ok &&
          (expected === undefined || matchesSubset(actual, expected)) &&
          Object.entries(matches ?? {}).every(([k, re]) => {
            const val = (actual as Record<string, unknown>)[k];
            return typeof val === "string" && new RegExp(re).test(val);
          });
        if (!passed)
          detail = res.ok
            ? `output mismatch: ${JSON.stringify(actual)}`
            : `error ${res.error.code}: ${res.error.message}`;
      } else {
        passed = !res.ok && res.error.code === c.expect.code;
        if (!passed)
          detail = res.ok ? "expected an error, got success" : `expected ${c.expect.code}, got ${res.error.code}`;
      }
      results.push({
        name: c.name,
        operationId: c.operationId,
        passed,
        durationMs: Math.round(performance.now() - t0),
        ...(detail ? { detail } : {}),
      });
    }
    const passed = results.filter((r) => r.passed).length;
    return ValidationReport.parse({
      specVersion: SPEC_VERSION,
      target: map.target,
      ranAt: nowIso(),
      results,
      summary: { total: results.length, passed, failed: results.length - passed },
    });
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
}

/**
 * Expected objects match when every expected key deep-equals the actual value (extra actual keys allowed
 * only at object level, e.g. artifact digests). Arrays and scalars must match exactly.
 */
export function matchesSubset(actual: unknown, expected: unknown): boolean {
  if (expected && typeof expected === "object" && !Array.isArray(expected)) {
    if (!actual || typeof actual !== "object" || Array.isArray(actual)) return false;
    return Object.entries(expected as Record<string, unknown>).every(([k, v]) =>
      matchesSubset((actual as Record<string, unknown>)[k], v),
    );
  }
  return isDeepStrictEqual(actual, expected);
}

export function applyValidation(map: CapabilityMap, report: ValidationReport): CapabilityMap {
  const evidence: Evidence[] = [...map.evidence];
  const operations = map.operations.map((op) => {
    const rs = report.results.filter((r) => r.operationId === op.id);
    if (rs.length === 0) return { ...op, status: "inferred" as const, confidence: Math.min(op.confidence, 0.5) };
    const allPassed = rs.every((r) => r.passed);
    const evId = `ev:validation:${op.id}`;
    evidence.push({
      id: evId,
      kind: "validated",
      summary:
        `${rs.filter((r) => r.passed).length}/${rs.length} validation cases passed against ${map.target.name} ${map.target.version ?? ""}`.trim(),
      source: { method: "validation-run", contentSha256: sha256(canonicalJson(rs)) },
      collectedAt: report.ranAt,
    });
    return {
      ...op,
      status: allPassed ? ("verified" as const) : ("inferred" as const),
      confidence: allPassed ? 0.95 : 0.3,
      evidence: [...op.evidence, evId],
      compatibility: {
        ...op.compatibility,
        testedVersions: allPassed && map.target.version ? [map.target.version] : [],
      },
    };
  });
  return CapabilityMap.parse({ ...map, evidence, operations });
}
