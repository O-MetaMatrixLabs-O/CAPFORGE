import { first } from "./format";
import type { AuditRecordView, AuditView } from "./types";

export type Outcome = "ok" | "failed" | "denied";

/** What happened to a call, in one word: it ran fine, it ran and failed, or policy refused it. */
export function outcomeOf(r: AuditRecordView): Outcome {
  if (r.decision === "denied") return "denied";
  return r.outcome?.ok ? "ok" : "failed";
}

/** Why it failed or was denied, for the table's detail column. */
export function outcomeDetail(r: AuditRecordView): string {
  if (r.decision === "denied") return r.reason ?? "denied by policy";
  if (r.outcome?.ok) return "";
  return r.outcome?.errorCode ?? r.reason ?? "failed";
}

export type IsolationState = "isolated" | "unsandboxed" | "not-run";

export function isolationOf(r: AuditRecordView): IsolationState {
  if (!r.sandbox) return "not-run"; // nothing was executed (for example a policy denial)
  return r.sandbox.isolated ? "isolated" : "unsandboxed";
}

export interface AuditFilters {
  q: string;
  outcome: "" | Outcome;
  permission: string;
  isolation: "" | IsolationState;
  source: "" | "rest" | "mcp";
}

export const NO_FILTERS: AuditFilters = { q: "", outcome: "", permission: "", isolation: "", source: "" };

const pick = <T extends string>(value: string, allowed: readonly T[]): T | "" =>
  (allowed as readonly string[]).includes(value) ? (value as T) : "";

/** Query-string values are untrusted: unknown values are ignored rather than trusted. */
export function parseAuditFilters(params: Record<string, string | string[] | undefined>): AuditFilters {
  return {
    q: first(params.q).slice(0, 100),
    outcome: pick(first(params.outcome), ["ok", "failed", "denied"] as const),
    permission: pick(first(params.permission), [
      "read",
      "write",
      "schema",
      "execute",
      "network",
      "administrative",
      "destructive",
    ] as const),
    isolation: pick(first(params.isolation), ["isolated", "unsandboxed", "not-run"] as const),
    source: pick(first(params.source), ["rest", "mcp"] as const),
  };
}

export function hasFilters(f: AuditFilters): boolean {
  return Object.values(f).some(Boolean);
}

export function filterRecords(records: readonly AuditRecordView[], f: AuditFilters): AuditRecordView[] {
  const q = f.q.trim().toLowerCase();
  return records.filter(
    (r) =>
      (!q ||
        r.operationId.toLowerCase().includes(q) ||
        r.principal.toLowerCase().includes(q) ||
        r.target.name.toLowerCase().includes(q) ||
        (r.outcome?.errorCode ?? "").toLowerCase().includes(q)) &&
      (!f.outcome || outcomeOf(r) === f.outcome) &&
      (!f.permission || r.permissions.includes(f.permission as never)) &&
      (!f.isolation || isolationOf(r) === f.isolation) &&
      (!f.source || r.source === f.source),
  );
}

export interface ChainState {
  level: "ok" | "bad" | "empty";
  title: string;
  detail: string;
}

/** The headline integrity indicator. A broken or unreadable log is always shown as broken, never as "no records". */
export function describeChain(audit: AuditView): ChainState {
  const unreadable = audit.sources.filter((s) => s.error);
  if (unreadable.length > 0) {
    const s = unreadable[0] as (typeof unreadable)[number];
    return {
      level: "bad",
      title: "Audit log unreadable",
      detail: `${s.name}.jsonl could not be parsed (${s.error}). Do not trust this history; keep the file as evidence.`,
    };
  }
  if (!audit.chain.valid) {
    const where = audit.chain.source ? `${audit.chain.source}.jsonl` : "an audit log";
    const at = audit.chain.brokenAt !== undefined ? ` at record #${audit.chain.brokenAt}` : "";
    return {
      level: "bad",
      title: "Hash chain broken",
      detail: `${where} fails verification${at}. A record was changed, removed or reordered after it was written.`,
    };
  }
  if (audit.total === 0) {
    return { level: "empty", title: "No records yet", detail: "Nothing has been executed through CAPFORGE yet." };
  }
  const logs = audit.sources.filter((s) => s.exists).length;
  return {
    level: "ok",
    title: "Hash chain verified",
    detail: `${audit.total} ${audit.total === 1 ? "record" : "records"} in ${logs} ${logs === 1 ? "log" : "logs"}; every record links to the one before it. This detects edits, not who made them.`,
  };
}
