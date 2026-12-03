import { permissionInfo, type Tone, worstTone } from "./permissions";
import type { OperationDoc, PackageDetail, RegistryEntry, ValidationCaseResult } from "./types";

export interface PackageSummary {
  key: string;
  name: string;
  version: string;
  target: string;
  targetVersion: string;
  license: string;
  operationCount: number;
  verifiedCount: number;
  /** Operations that always need an approval before they can run. */
  gatedCount: number;
  /** Union of permission classes over all operations, most severe last. */
  classes: string[];
  validation: { passed: number; total: number };
  validationTone: Tone;
  pin: string | undefined;
  installedAt: string;
}

const CLASS_ORDER = ["read", "execute", "write", "schema", "network", "administrative", "destructive"];

export function summarizePackage(e: RegistryEntry): PackageSummary {
  const classes = [...new Set(e.operations.flatMap((o) => o.permissions))].sort(
    (a, b) => CLASS_ORDER.indexOf(a) - CLASS_ORDER.indexOf(b),
  );
  const { passed, total } = e.validation;
  return {
    key: `${e.name}@${e.version}`,
    name: e.name,
    version: e.version,
    target: e.target.name,
    targetVersion: e.target.version ?? "unknown version",
    license: e.target.license,
    operationCount: e.operations.length,
    verifiedCount: e.operations.filter((o) => o.status === "verified").length,
    gatedCount: e.operations.filter((o) => o.requiresApproval).length,
    classes,
    validation: { passed, total },
    // No cases at all is not a pass.
    validationTone: total === 0 ? "warn" : passed === total ? "ok" : "bad",
    pin: e.target.executableSha256,
    installedAt: e.installedAt,
  };
}

/** Latest version per package name first (numeric version compare), then older versions. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/);
  const pb = b.split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "0";
    const y = pb[i] ?? "0";
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      if (nx !== ny) return nx - ny;
    } else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

export function sortPackages(entries: readonly RegistryEntry[]): RegistryEntry[] {
  return [...entries].sort((a, b) => a.name.localeCompare(b.name) || compareVersions(b.version, a.version));
}

/** Case-insensitive search over name, description, target and operation ids (same fields as the registry search). */
export function filterPackages(entries: readonly RegistryEntry[], query: string): RegistryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter(
    (e) =>
      e.name.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.target.name.toLowerCase().includes(q) ||
      e.operations.some((o) => o.id.toLowerCase().includes(q)),
  );
}

export interface OperationView {
  op: OperationDoc;
  tone: Tone;
  cases: ValidationCaseResult[];
  casesPassed: number;
  /** "verified" only counts if the operation really has cases and all of them passed. */
  caseState: "all-pass" | "some-fail" | "none";
}

export function operationViews(pkg: PackageDetail): OperationView[] {
  return pkg.capabilityMap.operations.map((op) => {
    const cases = pkg.validation.results.filter((r) => r.operationId === op.id);
    const casesPassed = cases.filter((c) => c.passed).length;
    return {
      op,
      tone: worstTone(op.permissions),
      cases,
      casesPassed,
      caseState: cases.length === 0 ? "none" : casesPassed === cases.length ? "all-pass" : "some-fail",
    };
  });
}

/** Properties of a JSON schema as `name: type` rows, `required` first. Tolerates schemas without properties. */
export function schemaRows(
  schema: Record<string, unknown>,
): { name: string; type: string; required: boolean; description?: string }[] {
  const props = (schema.properties ?? {}) as Record<
    string,
    { type?: unknown; description?: unknown; enum?: unknown[] }
  >;
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  return Object.entries(props)
    .map(([name, p]) => ({
      name,
      type: Array.isArray(p.type)
        ? p.type.join(" | ")
        : typeof p.type === "string"
          ? p.type
          : Array.isArray(p.enum)
            ? "enum"
            : "any",
      required: required.has(name),
      ...(typeof p.description === "string" ? { description: p.description } : {}),
    }))
    .sort((a, b) => Number(b.required) - Number(a.required) || a.name.localeCompare(b.name));
}

export { permissionInfo };
