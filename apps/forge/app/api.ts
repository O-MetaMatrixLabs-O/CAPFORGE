/** Server-side access to the CAPFORGE control-plane API. Never called from the browser. */
export const API_URL = process.env.CAPFORGE_API_URL ?? "http://127.0.0.1:4317";

export type Fetched<T> = { ok: true; data: T } | { ok: false; error: string };

export async function api<T>(path: string): Promise<Fetched<T>> {
  try {
    const res = await fetch(`${API_URL}${path}`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, data: (await res.json()) as T };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export interface StatusDoc {
  updated: string;
  items: { area: string; feature: string; status: string; where: string }[];
}
export interface RegistryEntry {
  name: string;
  version: string;
  description: string;
  target: { name: string; version?: string; executableSha256?: string; license: string };
  operations: { id: string; permissions: string[]; requiresApproval: boolean; status: string }[];
  installedAt: string;
  validation: { passed: number; total: number };
}
export interface AuditView {
  total: number;
  chain: { valid: boolean; brokenAt?: number };
  records: {
    id: string;
    seq: number;
    timestamp: string;
    principal: string;
    channel: string;
    operationId: string;
    decision: string;
    reason?: string;
    outcome?: { ok: boolean; errorCode?: string; durationMs: number };
  }[];
}
