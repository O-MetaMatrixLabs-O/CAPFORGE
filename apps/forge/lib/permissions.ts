import type { PermissionClass } from "./types";

export type Tone = "ok" | "info" | "warn" | "bad" | "neutral";

export interface PermissionInfo {
  label: string;
  tone: Tone;
  /** What the class means, in plain words. */
  summary: string;
  /** Whether CAPFORGE always needs an explicit approval before running it (mirrors APPROVAL_REQUIRED_CLASSES). */
  needsApproval: boolean;
}

export const PERMISSIONS: Record<PermissionClass, PermissionInfo> = {
  read: { label: "read", tone: "ok", summary: "Reads data; changes nothing.", needsApproval: false },
  execute: { label: "execute", tone: "info", summary: "Runs the target program.", needsApproval: false },
  write: { label: "write", tone: "warn", summary: "Changes data. Needs approval.", needsApproval: true },
  schema: {
    label: "schema",
    tone: "warn",
    summary: "Changes structure (for example tables). Needs approval.",
    needsApproval: true,
  },
  network: { label: "network", tone: "warn", summary: "Uses the network. Needs approval.", needsApproval: true },
  administrative: {
    label: "administrative",
    tone: "warn",
    summary: "Maintenance or configuration changes. Needs approval.",
    needsApproval: true,
  },
  destructive: { label: "destructive", tone: "bad", summary: "Can delete data. Needs approval.", needsApproval: true },
};

const UNKNOWN: PermissionInfo = {
  label: "unknown",
  tone: "neutral",
  summary: "Unrecognised permission class.",
  needsApproval: true,
};

export function permissionInfo(cls: string): PermissionInfo {
  return (PERMISSIONS as Record<string, PermissionInfo>)[cls] ?? { ...UNKNOWN, label: cls };
}

/** The most severe class decides how an operation is presented. */
const SEVERITY: Record<Tone, number> = { ok: 0, info: 1, neutral: 2, warn: 3, bad: 4 };
export function worstTone(classes: readonly string[]): Tone {
  return classes.map((c) => permissionInfo(c).tone).reduce<Tone>((a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a), "ok");
}
