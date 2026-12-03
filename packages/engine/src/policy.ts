/**
 * Capability-level authorization. Deny by default:
 *  1. the operation must be explicitly granted to the principal,
 *  2. each of its permission classes must be allowed,
 *  3. operations that require approval (write/schema/network/administrative/destructive, or flagged by the
 *     profile) execute only when the caller supplies an explicit approval for that invocation, or the
 *     operator pre-approved the operation id.
 */
import { APPROVAL_REQUIRED_CLASSES, type Operation, type PermissionClass } from "@capforge/capability-spec";

export interface PolicyConfig {
  /** Operation ids granted, or "*" for every operation in the loaded package. */
  grants: readonly string[] | "*";
  allowedPermissions: readonly PermissionClass[];
  /** Operation ids an operator has pre-approved for this session (e.g. capforge-mcp --approve). */
  preApproved?: readonly string[];
}

export interface PolicyDecision {
  allowed: boolean;
  code?: "NOT_GRANTED" | "PERMISSION_CLASS_DENIED" | "APPROVAL_REQUIRED";
  reason: string;
}

export function needsApproval(op: Pick<Operation, "permissions" | "requiresApproval">): boolean {
  return op.requiresApproval || op.permissions.some((p) => APPROVAL_REQUIRED_CLASSES.includes(p));
}

export class Policy {
  readonly config: PolicyConfig;
  constructor(config: PolicyConfig) {
    this.config = config;
  }

  isGranted(op: Pick<Operation, "id">): boolean {
    return this.config.grants === "*" || this.config.grants.includes(op.id);
  }

  /** Whether the operator pre-approved this operation (e.g. `--approve <id>`). */
  isPreApproved(op: Pick<Operation, "id">): boolean {
    return this.config.preApproved?.includes(op.id) ?? false;
  }

  /** Whether the operation should be visible to a client at all (capability filtering). */
  isVisible(op: Pick<Operation, "id" | "permissions">): boolean {
    return this.isGranted(op) && op.permissions.every((p) => this.config.allowedPermissions.includes(p));
  }

  decide(op: Pick<Operation, "id" | "permissions" | "requiresApproval">, ctx: { approved?: boolean }): PolicyDecision {
    if (!this.isGranted(op))
      return { allowed: false, code: "NOT_GRANTED", reason: `operation ${op.id} is not granted` };
    const denied = op.permissions.filter((p) => !this.config.allowedPermissions.includes(p));
    if (denied.length > 0) {
      return {
        allowed: false,
        code: "PERMISSION_CLASS_DENIED",
        reason: `permission class(es) not allowed: ${denied.join(", ")}`,
      };
    }
    if (needsApproval(op)) {
      const pre = this.config.preApproved?.includes(op.id) ?? false;
      if (!ctx.approved && !pre) {
        return { allowed: false, code: "APPROVAL_REQUIRED", reason: `operation ${op.id} requires explicit approval` };
      }
      return {
        allowed: true,
        reason: pre ? "granted; operator pre-approved" : "granted; approved for this invocation",
      };
    }
    return { allowed: true, reason: "granted" };
  }
}

/** Read-only default: only `read` operations, all of them granted. */
export const READ_ONLY_POLICY: PolicyConfig = { grants: "*", allowedPermissions: ["read"] };
