/**
 * CAPFORGE Capability Specification (CCS) v0.1.
 *
 * This module is the single source of truth for the intermediate representation that
 * every CAPFORGE plane exchanges: evidence, target identity, operations, capability maps,
 * adapter profiles, validation reports and package manifests. Every boundary parses with
 * these schemas; nothing downstream trusts unparsed input.
 */
import { z } from "zod";

export const SPEC_VERSION = "0.1.0" as const;

/** Explicit permission classes (mandate §5). Ordered roughly from least to most risk. */
export const PermissionClass = z.enum([
  "read",
  "write",
  "schema",
  "execute",
  "network",
  "administrative",
  "destructive",
]);
export type PermissionClass = z.infer<typeof PermissionClass>;

/** Permission classes that always require an explicit approval before execution. */
export const APPROVAL_REQUIRED_CLASSES: readonly PermissionClass[] = [
  "write",
  "schema",
  "network",
  "administrative",
  "destructive",
];

/** How a fact was established. Mirrors REA's observation/derivation/inference/unknown split. */
export const EvidenceKind = z.enum(["observed", "derived", "inferred", "declared", "validated"]);
export type EvidenceKind = z.infer<typeof EvidenceKind>;

/** Discovery status of a capability or feature (mandate §3.A). */
export const DiscoveryStatus = z.enum(["verified", "inferred", "inaccessible", "unsupported"]);
export type DiscoveryStatus = z.infer<typeof DiscoveryStatus>;

export const Sha256 = z.string().regex(/^[a-f0-9]{64}$/, "expected lowercase hex sha256");

export const Evidence = z.object({
  id: z.string().min(1),
  kind: EvidenceKind,
  summary: z.string(),
  source: z.object({
    method: z.enum(["process-output", "file", "adapter-profile", "validation-run"]),
    /** argv used to obtain the evidence, when method is process-output */
    argv: z.array(z.string()).optional(),
    stream: z.enum(["stdout", "stderr"]).optional(),
    /** sha256 of the full captured output or file the excerpt came from */
    contentSha256: Sha256.optional(),
  }),
  excerpt: z.string().max(4000).optional(),
  collectedAt: z.string().datetime(),
});
export type Evidence = z.infer<typeof Evidence>;

export const TargetKind = z.enum([
  "local-cli",
  // Planned kinds (not yet implemented by the engine; parsing accepts them for forward compatibility)
  "git-repository",
  "web-api",
  "mcp-server",
  "android-apk",
  "windows-pe",
  "library",
]);
export type TargetKind = z.infer<typeof TargetKind>;

export const TargetIdentity = z.object({
  id: z.string().min(1),
  kind: TargetKind,
  name: z.string().min(1),
  executablePath: z.string().optional(),
  executableSha256: Sha256.optional(),
  version: z.string().optional(),
  license: z.string().optional(),
  homepage: z.string().url().optional(),
});
export type TargetIdentity = z.infer<typeof TargetIdentity>;

/** JSON Schema document (draft 2020-12 subset). Kept opaque here; validated with Ajv at runtime. */
export const JsonSchemaDoc = z.record(z.string(), z.unknown());
export type JsonSchemaDoc = z.infer<typeof JsonSchemaDoc>;

const InputName = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/);

/** One element of a declarative argv template. Never concatenated into a shell string. */
export const ArgvToken = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("literal"), value: z.string() }),
  /** Insert the (string) input value as exactly one argv element. */
  z.object({ kind: z.literal("input"), name: InputName }),
  /** Insert `flag` when the boolean input is true. */
  z.object({ kind: z.literal("flag"), name: InputName, flag: z.string().regex(/^-{1,2}[a-zA-Z0-9-]+$/) }),
  /** Expand an object input {k: v} into repeated `flag k v` triples. */
  z.object({ kind: z.literal("named-args"), name: InputName, flag: z.string().regex(/^-{1,2}[a-zA-Z0-9-]+$/) }),
  /**
   * Build one argv element from a template containing exactly one `{}` placeholder, replaced by a
   * double-quoted SQL identifier derived from the named input (must match `[A-Za-z_][A-Za-z0-9_]*`).
   */
  z.object({
    kind: z.literal("sql-ident"),
    name: InputName,
    template: z.string().refine((s) => (s.match(/\{\}/g) ?? []).length === 1, {
      message: "template must contain exactly one {}",
    }),
  }),
]);
export type ArgvToken = z.infer<typeof ArgvToken>;

export const ResourceLimits = z.object({
  timeoutMs: z.number().int().positive().max(120_000),
  maxOutputBytes: z
    .number()
    .int()
    .positive()
    .max(64 * 1024 * 1024),
  /** Address-space limit applied with prlimit(1) when available (Linux). */
  maxMemoryBytes: z.number().int().positive().optional(),
  cpuSeconds: z.number().int().positive().optional(),
  maxInputBytes: z
    .number()
    .int()
    .positive()
    .max(64 * 1024 * 1024)
    .default(1024 * 1024),
});
export type ResourceLimits = z.infer<typeof ResourceLimits>;

export const CliExecution = z.object({
  kind: z.literal("cli"),
  argv: z.array(ArgvToken),
  /** How stdin is fed: JSON-encode an input, pass a string input verbatim, or nothing. */
  stdin: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("none") }),
      z.object({
        mode: z.literal("json"),
        from: InputName,
        /**
         * Fail with INPUT_REQUIRED when `from` is absent and this boolean input is not true. Stops the target from
         * silently reading an empty stdin (jq: no `input` and no `nullInput` used to return `[]`).
         */
        requiredUnless: InputName.optional(),
      }),
      z.object({ mode: z.literal("text"), from: InputName }),
    ])
    .default({ mode: "none" }),
  /** How the process result is mapped to the operation output. */
  result: z.discriminatedUnion("mode", [
    /** newline-delimited JSON values on stdout -> { results: [...] } */
    z.object({ mode: z.literal("json-lines") }),
    /** stdout text -> { text } ; optional regex capture -> { value } */
    z.object({ mode: z.literal("text"), capture: z.string().optional() }),
    /** exit code mapping -> { ok: boolean, message? } */
    z.object({
      mode: z.literal("exit-status"),
      trueCodes: z.array(z.number().int()),
      falseCodes: z.array(z.number().int()),
    }),
    /**
     * stdout is a single JSON value (typically a JSON array from `sqlite3 -json`). Empty stdout
     * becomes `{ results: [] }` or `{ ok: true }` depending on `empty`.
     */
    z.object({
      mode: z.literal("json"),
      empty: z.enum(["results-empty", "ok"]).default("results-empty"),
    }),
  ]),
  /** Optional harness-side output sink. Writes only inside the CAPFORGE artifact directory. */
  sink: z.object({ kind: z.literal("artifact-file"), nameFrom: InputName }).optional(),
  successExitCodes: z.array(z.number().int()).default([0]),
  limits: ResourceLimits,
  /**
   * Runtime guards evaluated by the harness before spawn. Enforcement is in the engine, not just
   * permission labels: workspace paths are resolved inside an allow-listed directory, SQL is
   * classified (fail-closed) against allowed permission classes, and jq filters may not use modules.
   */
  guards: z
    .object({
      workspacePath: z
        .object({
          input: InputName,
          /** When true, the resolved path must already exist (and must not be a symlink). */
          mustExist: z.boolean().default(true),
        })
        .optional(),
      sql: z
        .object({
          input: InputName,
          allowedClasses: z.array(PermissionClass).min(1),
        })
        .optional(),
      /** jq filter guard: rejects module/search-path/file-name constructs (`import`, `include`, ...). */
      jqFilter: z.object({ input: InputName }).optional(),
    })
    .optional(),
});
export type CliExecution = z.infer<typeof CliExecution>;

export const FailureMode = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  description: z.string(),
});
export type FailureMode = z.infer<typeof FailureMode>;

export const Operation = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/),
  title: z.string(),
  description: z.string(),
  permissions: z.array(PermissionClass).min(1),
  sideEffects: z.array(z.string()),
  requiresApproval: z.boolean(),
  input: JsonSchemaDoc,
  output: JsonSchemaDoc,
  execution: CliExecution,
  failureModes: z.array(FailureMode),
  status: DiscoveryStatus,
  confidence: z.number().min(0).max(1),
  evidence: z.array(z.string()),
  compatibility: z.object({ testedVersions: z.array(z.string()), versionRange: z.string().optional() }),
});
export type Operation = z.infer<typeof Operation>;

export const ObservedOption = z.object({
  short: z.string().optional(),
  long: z.string().optional(),
  argument: z.string().optional(),
  description: z.string(),
  evidenceId: z.string(),
});
export type ObservedOption = z.infer<typeof ObservedOption>;

export const UnexposedFeature = z.object({
  feature: z.string(),
  status: DiscoveryStatus,
  reason: z.string(),
  evidence: z.array(z.string()).default([]),
});
export type UnexposedFeature = z.infer<typeof UnexposedFeature>;

export const CapabilityMap = z.object({
  specVersion: z.literal(SPEC_VERSION),
  target: TargetIdentity,
  generatedAt: z.string().datetime(),
  generator: z.object({ name: z.string(), version: z.string(), profile: z.string() }),
  evidence: z.array(Evidence),
  observedOptions: z.array(ObservedOption),
  operations: z.array(Operation),
  notExposed: z.array(UnexposedFeature),
  limitations: z.array(z.string()),
});
export type CapabilityMap = z.infer<typeof CapabilityMap>;

/** Declarative operation template contributed by an adapter profile. */
export const OperationTemplate = Operation.omit({
  status: true,
  confidence: true,
  evidence: true,
  compatibility: true,
}).extend({
  /** Options that inspection must observe in the target's help output for this operation to be offered. */
  requiresOptions: z.array(z.string()),
});
export type OperationTemplate = z.infer<typeof OperationTemplate>;

export const ValidationCase = z.object({
  name: z.string(),
  operationId: z.string(),
  input: z.record(z.string(), z.unknown()),
  approved: z.boolean().default(false),
  expect: z.discriminatedUnion("outcome", [
    z.object({
      outcome: z.literal("ok"),
      /** Expected output; objects match as a recursive subset. */
      output: z.unknown().optional(),
      /** Top-level output keys whose string value must match the given regular expression. */
      matches: z.record(z.string(), z.string()).optional(),
    }),
    z.object({ outcome: z.literal("error"), code: z.string() }),
  ]),
});
export type ValidationCase = z.infer<typeof ValidationCase>;

export const AdapterProfile = z.object({
  id: z.string(),
  version: z.string(),
  target: z.object({
    name: z.string(),
    command: z.string(),
    license: z.string(),
    homepage: z.string().url(),
    versionRange: z.string(),
  }),
  probes: z.object({
    version: z.object({ args: z.array(z.string()), pattern: z.string() }),
    help: z.object({ args: z.array(z.string()) }),
    /** Extra read-only probes (e.g. sqlite3 `.help`) recorded as evidence with provenance. */
    additional: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z][a-z0-9-]*$/),
          args: z.array(z.string()),
          summary: z.string(),
        }),
      )
      .optional(),
  }),
  operations: z.array(OperationTemplate),
  /** Observed options deliberately not exposed, with the reason. */
  excludedOptions: z.record(z.string(), z.string()),
  cases: z.array(ValidationCase),
  limitations: z.array(z.string()),
});
export type AdapterProfile = z.infer<typeof AdapterProfile>;

export const ValidationCaseResult = z.object({
  name: z.string(),
  operationId: z.string(),
  passed: z.boolean(),
  durationMs: z.number(),
  detail: z.string().optional(),
});
export type ValidationCaseResult = z.infer<typeof ValidationCaseResult>;

export const ValidationReport = z.object({
  specVersion: z.literal(SPEC_VERSION),
  target: TargetIdentity,
  ranAt: z.string().datetime(),
  results: z.array(ValidationCaseResult),
  summary: z.object({ total: z.number().int(), passed: z.number().int(), failed: z.number().int() }),
});
export type ValidationReport = z.infer<typeof ValidationReport>;

export const PackageManifest = z.object({
  apiVersion: z.literal("capforge.metamatrixlabs/v0.1"),
  kind: z.literal("CapabilityPackage"),
  metadata: z.object({
    name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/),
    description: z.string(),
    createdAt: z.string().datetime(),
    specVersion: z.literal(SPEC_VERSION),
  }),
  target: z.object({
    name: z.string(),
    version: z.string().optional(),
    executableSha256: Sha256.optional(),
    license: z.string(),
    homepage: z.string().url().optional(),
  }),
  operations: z.array(
    z.object({
      id: z.string(),
      permissions: z.array(PermissionClass),
      requiresApproval: z.boolean(),
      status: DiscoveryStatus,
    }),
  ),
  files: z.object({
    capabilityMap: z.string(),
    validationReport: z.string(),
    tests: z.string(),
    permissions: z.string(),
    checksums: z.string(),
  }),
  integrity: z.object({
    algorithm: z.literal("sha256"),
    /** Signatures are Planned (ADR-0008); always empty in v0.1. */
    signatures: z.array(z.unknown()).max(0),
  }),
});
export type PackageManifest = z.infer<typeof PackageManifest>;

export const AuditDecision = z.enum(["allowed", "denied"]);

export const AuditRecord = z.object({
  seq: z.number().int().nonnegative(),
  id: z.string(),
  timestamp: z.string().datetime(),
  principal: z.string(),
  channel: z.enum(["mcp", "rest", "cli", "sdk", "validation", "internal"]),
  operationId: z.string(),
  permissions: z.array(PermissionClass),
  decision: AuditDecision,
  reason: z.string().optional(),
  approved: z.boolean(),
  inputSha256: Sha256,
  target: z.object({ name: z.string(), executableSha256: Sha256.optional() }),
  argv: z.array(z.string()).optional(),
  /** Isolation that applied to the execution (absent when nothing was executed, e.g. a policy denial). */
  sandbox: z
    .object({
      provider: z.string(),
      isolated: z.boolean(),
      network: z.boolean(),
      seccomp: z.boolean(),
      mounts: z.array(z.object({ path: z.string(), mode: z.enum(["ro", "rw"]) })),
      note: z.string().optional(),
    })
    .optional(),
  outcome: z
    .object({
      ok: z.boolean(),
      errorCode: z.string().optional(),
      exitCode: z.number().int().nullable().optional(),
      durationMs: z.number(),
      outputSha256: Sha256.optional(),
      timedOut: z.boolean().optional(),
    })
    .optional(),
  prevHash: Sha256.nullable(),
  hash: Sha256,
});
export type AuditRecord = z.infer<typeof AuditRecord>;

/** JSON Schema exports of the core documents, for non-TypeScript consumers. */
export function exportJsonSchemas(): Record<string, unknown> {
  return {
    "capability-map.schema.json": z.toJSONSchema(CapabilityMap, { io: "input" }),
    "adapter-profile.schema.json": z.toJSONSchema(AdapterProfile, { io: "input" }),
    "package-manifest.schema.json": z.toJSONSchema(PackageManifest, { io: "input" }),
    "validation-report.schema.json": z.toJSONSchema(ValidationReport, { io: "input" }),
    "audit-record.schema.json": z.toJSONSchema(AuditRecord, { io: "input" }),
  };
}
