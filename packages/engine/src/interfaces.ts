/**
 * Extension interfaces for the Execution Plane. Implementations register with the engine without changing it.
 *
 *  - AnalysisEngine: discovers evidence about a target (built-in CLI probes today; REA via MCP planned).
 *  - ExecutionProvider: runs a process under an isolation strategy (bubblewrap by default, see ./sandbox/provider.ts;
 *    a plain process only when the operator disables the sandbox; nsjail/gVisor/Landlock can plug in here later).
 *  - TargetAdapter: declarative knowledge about one application (AdapterProfile), see adapters/*.
 */
import type { AdapterProfile, Evidence, ObservedOption, TargetIdentity, TargetKind } from "@capforge/capability-spec";
import { runSandboxed, type SandboxRequest, type SandboxResult } from "./sandbox.ts";

export interface AnalysisResult {
  target: TargetIdentity;
  evidence: Evidence[];
  observedOptions: ObservedOption[];
}

export interface AnalysisEngine {
  readonly id: string;
  /** Target kinds this engine can analyse. */
  readonly supports: readonly TargetKind[];
  /** Read-only analysis. Must not mutate the target or execute it beyond declared probes. */
  analyze(target: TargetIdentity, profile?: AdapterProfile): Promise<AnalysisResult>;
}

export interface ExecutionProvider {
  readonly id: string;
  /** Guarantees this provider enforces; policy may require specific ones per permission class. */
  readonly guarantees: readonly (
    | "no-shell"
    | "minimal-env"
    | "scratch-cwd"
    | "timeout"
    | "rlimits"
    | "no-network"
    | "fs-readonly"
    | "fs-minimal"
    | "pid-isolation"
    | "seccomp"
  )[];
  /** Run one request. Must throw SANDBOX_UNAVAILABLE / SANDBOX_FAILED rather than run with less isolation. */
  run(req: SandboxRequest): Promise<SandboxResult>;
}

/** Plain child process, no OS isolation. Prefer `defaultExecutionProvider()`; this exists for explicit opt-out. */
export const processExecutionProvider: ExecutionProvider = {
  id: "process",
  guarantees: ["no-shell", "minimal-env", "scratch-cwd", "timeout", "rlimits"],
  run: runSandboxed,
};
