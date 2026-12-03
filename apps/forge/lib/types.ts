/** Shapes returned by the CAPFORGE control-plane API (apps/server). Mirrors the server; nothing here is invented. */

export type PermissionClass = "read" | "write" | "schema" | "execute" | "network" | "administrative" | "destructive";

export interface Health {
  status: string;
  version: string;
  platform?: string;
  sandbox: { mode: "required" | "off"; available: boolean; detail?: string };
}

export interface EnvironmentCheck {
  id: string;
  level: "ok" | "warn" | "fail";
  message: string;
  hint?: string;
}
export interface Environment {
  platform: string;
  arch: string;
  node: string;
  home: string;
  checks: EnvironmentCheck[];
}

export interface StatusDoc {
  updated: string;
  items: { area: string; feature: string; status: string; where: string }[];
}

export interface RegistryEntry {
  name: string;
  version: string;
  description: string;
  target: { name: string; version?: string; executableSha256?: string; license: string; homepage?: string };
  operations: { id: string; permissions: PermissionClass[]; requiresApproval: boolean; status: string }[];
  installedAt: string;
  path: string;
  validation: { passed: number; total: number };
}

export interface OperationDoc {
  id: string;
  title: string;
  description: string;
  permissions: PermissionClass[];
  sideEffects: string[];
  requiresApproval: boolean;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  status: string;
  confidence: number;
  failureModes?: { code: string; description?: string; message?: string }[];
}

export interface ValidationCaseResult {
  name: string;
  operationId: string;
  passed: boolean;
  durationMs: number;
  detail?: string;
}

export interface PackageDetail {
  manifest: {
    metadata: { name: string; version: string; description: string; createdAt: string };
    target: RegistryEntry["target"];
  };
  capabilityMap: {
    target: { name: string; executablePath?: string; executableSha256?: string; version?: string };
    operations: OperationDoc[];
    limitations: string[];
  };
  validation: {
    ranAt: string;
    results: ValidationCaseResult[];
    summary: { total: number; passed: number; failed: number };
  };
  integrity: { algorithm: string; verified: boolean; files: Record<string, string> };
  location: string;
  versions: { version: string; installedAt: string }[];
}

export type AuditSourceName = "rest" | "mcp";
export interface AuditRecordView {
  id: string;
  seq: number;
  timestamp: string;
  principal: string;
  channel: string;
  source: AuditSourceName;
  operationId: string;
  permissions: PermissionClass[];
  decision: "allowed" | "denied";
  reason?: string;
  approved: boolean;
  target: { name: string; executableSha256?: string };
  sandbox?: { provider: string; isolated: boolean; network: boolean; seccomp: boolean; note?: string };
  outcome?: { ok: boolean; errorCode?: string; exitCode?: number | null; durationMs: number; timedOut?: boolean };
}
export interface AuditSourceView {
  name: AuditSourceName;
  path: string;
  exists: boolean;
  total: number;
  chain: { valid: boolean; brokenAt?: number };
  error?: string;
}
export interface AuditView {
  total: number;
  chain: { valid: boolean; brokenAt?: number; source?: AuditSourceName };
  sources: AuditSourceView[];
  records: AuditRecordView[];
}
