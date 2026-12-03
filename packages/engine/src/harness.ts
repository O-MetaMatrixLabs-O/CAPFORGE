/**
 * Harness runtime: executes Capability Specification operations against the real target.
 * One shared implementation is used by every protocol surface (MCP, REST, validation), so authorization,
 * validation, sandboxing and auditing cannot diverge between interfaces.
 */
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AuditRecord, CapabilityMap, CliExecution, Operation } from "@capforge/capability-spec";
import type { ValidateFunction } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { AuditSink } from "./audit.ts";
import type { ExecutionProvider } from "./interfaces.ts";
import { assertSafeJqFilter } from "./jq-filter.ts";
import { needsApproval, type Policy } from "./policy.ts";
import { defaultExecutionProvider } from "./sandbox/provider.ts";
import type { SandboxReport, SandboxRequest } from "./sandbox.ts";
import { assertAllowedSqlClass, classifySql } from "./sql-classify.ts";
import { CapforgeError, canonicalJson, sha256, sha256File } from "./util.ts";
import { resolveWorkspaceFile } from "./workspace-path.ts";

export interface InvocationContext {
  principal: string;
  channel: AuditRecord["channel"];
  /** Explicit, per-invocation approval for operations that require it. */
  approved?: boolean;
}

export type InvocationResult =
  | { ok: true; output: Record<string, unknown>; auditId: string; durationMs: number }
  | { ok: false; error: { code: string; message: string }; auditId: string };

export interface HarnessOptions {
  map: CapabilityMap;
  policy: Policy;
  audit: AuditSink;
  /** Directory for harness-side artifact sinks (write operations). Absent = sinks unavailable. */
  artifactDir?: string;
  /** Isolation strategy. Default: process sandbox (ADR-0007). */
  executionProvider?: ExecutionProvider;
  /**
   * Allow-listed directory for operation path inputs (sqlite3 database files, etc.).
   * Required when an operation declares `execution.guards.workspacePath`.
   */
  workspaceDir?: string;
}

const WRITE_CLASSES = new Set(["write", "schema", "administrative", "destructive"]);
const ARTIFACT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const STDERR_EXCERPT = 2000;

export class Harness {
  readonly map: CapabilityMap;
  readonly policy: Policy;
  private readonly audit: AuditSink;
  private readonly artifactDir: string | undefined;
  private readonly workspaceDir: string | undefined;
  private readonly provider: ExecutionProvider;
  private readonly ajv = new Ajv2020({ allErrors: true, strict: false });
  private readonly validators = new Map<string, { input: ValidateFunction; output: ValidateFunction }>();
  private integrityCache: { key: string; ok: boolean } | undefined;

  constructor(opts: HarnessOptions) {
    this.map = opts.map;
    this.policy = opts.policy;
    this.audit = opts.audit;
    this.artifactDir = opts.artifactDir;
    this.workspaceDir = opts.workspaceDir;
    this.provider = opts.executionProvider ?? defaultExecutionProvider();
    for (const op of this.map.operations) {
      this.validators.set(op.id, { input: this.ajv.compile(op.input), output: this.ajv.compile(op.output) });
    }
  }

  operations(): readonly Operation[] {
    return this.map.operations;
  }

  /** Operations the current policy allows a client to see. */
  visibleOperations(): Operation[] {
    return this.map.operations.filter((op) => this.policy.isVisible(op));
  }

  /**
   * Why a client of this harness could never successfully call `op` right now, or null when it can.
   * `policy`: not granted or its permission class is not allowed (deny by default, intentionally invisible).
   * `approval`: needs approval and the operator did not pre-approve it, so every call would be refused
   * (MCP and REST callers cannot approve themselves). `workspace`: needs a workspace directory and none is configured.
   */
  unavailable(op: Operation): { kind: "policy" | "approval" | "workspace"; reason: string } | null {
    if (!this.policy.isVisible(op)) {
      return { kind: "policy", reason: "not granted or its permission class is not allowed by policy" };
    }
    if (needsApproval(op) && !this.policy.isPreApproved(op)) {
      return { kind: "approval", reason: `requires approval and ${op.id} is not pre-approved (--approve ${op.id})` };
    }
    if (op.execution.guards?.workspacePath && !this.workspaceDir) {
      return { kind: "workspace", reason: "needs a workspace directory and none is configured (--workspace <dir>)" };
    }
    return null;
  }

  /** Operations that are visible under policy and can actually succeed; what a tool list should offer. */
  usableOperations(): Operation[] {
    return this.map.operations.filter((op) => this.unavailable(op) === null);
  }

  async invoke(operationId: string, input: unknown, ctx: InvocationContext): Promise<InvocationResult> {
    const started = performance.now();
    const inputJson = canonicalJson(input ?? {});
    const inputSha256 = sha256(inputJson);
    const target = {
      name: this.map.target.name,
      ...(this.map.target.executableSha256 ? { executableSha256: this.map.target.executableSha256 } : {}),
    };
    const op = this.map.operations.find((o) => o.id === operationId);

    const fail = async (
      code: string,
      message: string,
      extra: Partial<AuditRecord["outcome"]> & { argv?: string[]; denied?: boolean; sandbox?: SandboxReport } = {},
    ) => {
      const { argv, denied, sandbox, ...outcome } = extra;
      const rec = await this.audit.append({
        principal: ctx.principal,
        channel: ctx.channel,
        operationId,
        permissions: op?.permissions ?? [],
        decision: denied ? "denied" : "allowed",
        reason: message,
        approved: ctx.approved === true,
        inputSha256,
        target,
        ...(argv ? { argv } : {}),
        ...(sandbox ? { sandbox } : {}),
        outcome: { ok: false, errorCode: code, durationMs: Math.round(performance.now() - started), ...outcome },
      });
      return { ok: false as const, error: { code, message }, auditId: rec.id };
    };

    if (!op) return fail("UNKNOWN_OPERATION", `unknown operation: ${operationId}`, { denied: true });

    const decision = this.policy.decide(op, { approved: ctx.approved === true });
    if (!decision.allowed) return fail(decision.code ?? "DENIED", decision.reason, { denied: true });

    if (Buffer.byteLength(inputJson) > op.execution.limits.maxInputBytes) {
      return fail("INPUT_TOO_LARGE", `input exceeds ${op.execution.limits.maxInputBytes} bytes`);
    }
    const v = this.validators.get(op.id);
    if (!v?.input(input)) {
      return fail("INVALID_INPUT", `input does not match schema: ${this.ajv.errorsText(v?.input.errors)}`);
    }
    let args = input as Record<string, unknown>;

    try {
      await this.verifyExecutable();
    } catch (e) {
      return fail("TARGET_INTEGRITY", e instanceof Error ? e.message : String(e));
    }

    try {
      args = await this.applyGuards(op.execution, args);
    } catch (e) {
      const code = e instanceof CapforgeError ? e.code : "INVALID_INPUT";
      return fail(code, e instanceof Error ? e.message : String(e), { denied: code.endsWith("DENIED") });
    }

    let argv: string[];
    let redacted: string[];
    let stdin: string | undefined;
    try {
      ({ argv, redacted } = buildArgvWithRedaction(op.execution, args));
      stdin = buildStdin(op.execution, args);
    } catch (e) {
      return fail(e instanceof CapforgeError ? e.code : "INVALID_INPUT", e instanceof Error ? e.message : String(e));
    }

    const exe = this.map.target.executablePath as string;
    let res: Awaited<ReturnType<ExecutionProvider["run"]>>;
    try {
      res = await this.provider.run({
        executable: exe,
        args: argv,
        stdin,
        limits: op.execution.limits,
        ...this.sandboxScope(op),
      });
    } catch (e) {
      if (e instanceof CapforgeError && e.code.startsWith("SANDBOX_")) {
        return fail(e.code, e.message, {
          argv: [exe, ...redacted],
          sandbox: {
            provider: this.provider.id,
            isolated: false,
            network: false,
            seccomp: false,
            mounts: [],
            note: "refused: nothing was executed",
          },
        });
      }
      throw e;
    }
    const procOutcome = {
      exitCode: res.exitCode,
      timedOut: res.timedOut,
      argv: [exe, ...redacted],
      sandbox: res.sandbox,
    };
    if (res.timedOut) return fail("TIMEOUT", `process exceeded ${op.execution.limits.timeoutMs} ms`, procOutcome);
    if (res.outputLimitExceeded)
      return fail("OUTPUT_LIMIT", `process output exceeded ${op.execution.limits.maxOutputBytes} bytes`, procOutcome);

    let output: Record<string, unknown>;
    const r = op.execution.result;
    if (r.mode === "exit-status") {
      if (res.exitCode !== null && r.trueCodes.includes(res.exitCode)) output = { ok: true };
      else if (res.exitCode !== null && r.falseCodes.includes(res.exitCode))
        output = { ok: false, message: res.stderr.trim().slice(0, STDERR_EXCERPT) };
      else
        return fail(
          "PROCESS_FAILED",
          `exit ${res.exitCode}: ${res.stderr.trim().slice(0, STDERR_EXCERPT)}`,
          procOutcome,
        );
    } else {
      if (res.exitCode === null || !op.execution.successExitCodes.includes(res.exitCode)) {
        return fail(
          "PROCESS_FAILED",
          `exit ${res.exitCode ?? res.signal}: ${res.stderr.trim().slice(0, STDERR_EXCERPT)}`,
          procOutcome,
        );
      }
      if (r.mode === "json-lines") {
        try {
          output = {
            results: res.stdout
              .split("\n")
              .filter((l) => l.trim())
              .map((l) => JSON.parse(l) as unknown),
          };
        } catch (e) {
          return fail(
            "OUTPUT_PARSE_ERROR",
            `stdout is not newline-delimited JSON: ${(e as Error).message}`,
            procOutcome,
          );
        }
      } else if (r.mode === "json") {
        const text = res.stdout.trim();
        if (!text) {
          output = r.empty === "ok" ? { ok: true } : { results: [] };
        } else {
          try {
            const parsed: unknown = JSON.parse(text);
            output = Array.isArray(parsed) ? { results: parsed } : { results: [parsed] };
            if (r.empty === "ok") output = { ok: true, ...output };
          } catch (e) {
            return fail("OUTPUT_PARSE_ERROR", `stdout is not JSON: ${(e as Error).message}`, procOutcome);
          }
        }
      } else {
        const text = res.stdout.trim();
        if (r.capture) {
          const m = new RegExp(r.capture, "m").exec(text);
          if (!m?.[1])
            return fail("OUTPUT_PARSE_ERROR", "stdout did not match the declared capture pattern", procOutcome);
          output = { value: m[1] };
        } else output = { text };
      }
    }

    if (op.execution.sink) {
      try {
        output = { ...output, artifact: await this.writeArtifact(String(args[op.execution.sink.nameFrom]), output) };
      } catch (e) {
        const code = e instanceof CapforgeError ? e.code : "SINK_FAILED";
        return fail(code, e instanceof Error ? e.message : String(e), procOutcome);
      }
    }

    if (!v.output(output)) {
      return fail(
        "OUTPUT_CONTRACT_VIOLATION",
        `output does not match contract: ${this.ajv.errorsText(v.output.errors)}`,
        procOutcome,
      );
    }

    const durationMs = Math.round(performance.now() - started);
    const rec = await this.audit.append({
      principal: ctx.principal,
      channel: ctx.channel,
      operationId,
      permissions: op.permissions,
      decision: "allowed",
      reason: decision.reason,
      approved: ctx.approved === true,
      inputSha256,
      target,
      argv: [exe, ...redacted],
      sandbox: res.sandbox,
      outcome: {
        ok: true,
        exitCode: res.exitCode,
        durationMs,
        outputSha256: sha256(canonicalJson(output)),
        timedOut: false,
      },
    });
    return { ok: true, output, auditId: rec.id, durationMs };
  }

  /**
   * What the target may see for this operation: the workspace (if the operation uses one) read-only, or read-write
   * only for write/schema/administrative/destructive operations, which reach this point only after policy and approval
   * allowed them. Network only for the `network` class.
   */
  private sandboxScope(op: Operation): Pick<SandboxRequest, "mounts" | "network"> {
    const writable = op.permissions.some((p) => WRITE_CLASSES.has(p));
    const mounts =
      op.execution.guards?.workspacePath && this.workspaceDir ? [{ path: this.workspaceDir, writable }] : [];
    return { mounts, network: op.permissions.includes("network") };
  }

  /** Refuse to run if the executable no longer matches the hash pinned at intake. */
  private async verifyExecutable(): Promise<void> {
    const { executablePath, executableSha256 } = this.map.target;
    if (!executablePath || !executableSha256) throw new Error("target has no pinned executable");
    const st = await stat(executablePath);
    const key = `${st.ino}:${st.size}:${st.mtimeMs}`;
    if (this.integrityCache?.key === key) {
      if (!this.integrityCache.ok) throw new Error("executable hash mismatch");
      return;
    }
    const actual = await sha256File(executablePath);
    const ok = actual === executableSha256;
    this.integrityCache = { key, ok };
    if (!ok) throw new Error(`executable hash mismatch: expected ${executableSha256}, found ${actual}`);
  }

  private async applyGuards(exec: CliExecution, input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const guards = exec.guards;
    if (!guards) return input;
    const next = { ...input };
    if (guards.workspacePath) {
      if (!this.workspaceDir) {
        throw new CapforgeError("WORKSPACE_REQUIRED", "this operation requires a workspace directory");
      }
      const raw = next[guards.workspacePath.input];
      if (typeof raw !== "string") throw new CapforgeError("INVALID_INPUT", "database path must be a string");
      next[guards.workspacePath.input] = resolveWorkspaceFile(this.workspaceDir, raw, {
        mustExist: guards.workspacePath.mustExist,
      });
    }
    if (guards.jqFilter) {
      const raw = next[guards.jqFilter.input];
      if (typeof raw !== "string") throw new CapforgeError("INVALID_INPUT", "jq filter must be a string");
      assertSafeJqFilter(raw);
    }
    if (guards.sql) {
      const raw = next[guards.sql.input];
      if (typeof raw !== "string") throw new CapforgeError("INVALID_INPUT", "SQL statement must be a string");
      const databasePath = guards.workspacePath ? String(next[guards.workspacePath.input]) : undefined;
      const classification = await classifySql(raw, {
        databasePath,
        executable: this.map.target.executablePath,
        // CLI fallback EXPLAIN runs through the same provider, with the workspace read-only.
        run: (req) =>
          this.provider.run({
            ...req,
            mounts: this.workspaceDir ? [{ path: this.workspaceDir, writable: false }] : [],
          }),
      });
      assertAllowedSqlClass(classification, guards.sql.allowedClasses);
    }
    return next;
  }

  private async writeArtifact(name: string, content: Record<string, unknown>) {
    if (!this.artifactDir) throw new CapforgeError("SINK_UNAVAILABLE", "no artifact directory configured");
    if (!ARTIFACT_NAME.test(name) || name.includes(".."))
      throw new CapforgeError("INVALID_INPUT", `invalid artifact name: ${name}`);
    await mkdir(this.artifactDir, { recursive: true });
    const data = `${JSON.stringify(content, null, 2)}\n`;
    try {
      await writeFile(join(this.artifactDir, name), data, { flag: "wx", mode: 0o600 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST")
        throw new CapforgeError("ARTIFACT_EXISTS", `artifact already exists (no overwrite): ${name}`);
      throw e;
    }
    return { name, bytes: Buffer.byteLength(data), sha256: sha256(data) };
  }
}

/**
 * Build the argv array from the template. Also returns a redacted copy for audit records in which every
 * caller-supplied element is replaced by a placeholder carrying a short digest (no raw inputs in logs).
 */
export function buildArgv(exec: CliExecution, input: Record<string, unknown>): string[] {
  return buildArgvWithRedaction(exec, input).argv;
}

export function buildArgvWithRedaction(
  exec: CliExecution,
  input: Record<string, unknown>,
): { argv: string[]; redacted: string[] } {
  const argv: string[] = [];
  const redacted: string[] = [];
  const secret = (label: string, v: string) => {
    argv.push(v);
    redacted.push(`<${label} sha256:${sha256(v).slice(0, 12)}>`);
  };
  const lit = (v: string) => {
    argv.push(v);
    redacted.push(v);
  };
  for (const t of exec.argv) {
    switch (t.kind) {
      case "literal":
        lit(t.value);
        break;
      case "input": {
        const v = input[t.name];
        if (typeof v !== "string") throw new Error(`input ${t.name} must be a string`);
        secret(`input:${t.name}`, v);
        break;
      }
      case "flag":
        if (input[t.name] === true) lit(t.flag);
        break;
      case "named-args": {
        const v = input[t.name];
        if (v === undefined) break;
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`input ${t.name} must be an object`);
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
          if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new Error(`invalid argument name: ${k}`);
          if (typeof val !== "string") throw new Error(`argument ${k} must be a string`);
          lit(t.flag);
          lit(k);
          secret(`input:${t.name}.${k}`, val);
        }
        break;
      }
      case "sql-ident": {
        const v = input[t.name];
        if (typeof v !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) {
          throw new Error(`input ${t.name} must be a SQL identifier`);
        }
        const quoted = `"${v.replaceAll('"', '""')}"`;
        secret(`input:${t.name}`, t.template.replace("{}", quoted));
        break;
      }
    }
  }
  return { argv, redacted };
}

function buildStdin(exec: CliExecution, input: Record<string, unknown>): string | undefined {
  const s = exec.stdin;
  if (s.mode === "none") return undefined;
  const v = input[s.from];
  if (s.mode === "json") {
    if (v === undefined && s.requiredUnless && input[s.requiredUnless] !== true) {
      throw new CapforgeError(
        "INPUT_REQUIRED",
        `'${s.from}' is required (the JSON value to process). Pass it, or set ${s.requiredUnless}: true to run without input.`,
      );
    }
    return v === undefined ? "" : JSON.stringify(v);
  }
  if (typeof v !== "string") throw new Error(`input ${s.from} must be a string`);
  return v;
}
