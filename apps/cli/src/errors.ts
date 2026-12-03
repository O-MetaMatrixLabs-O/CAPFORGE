/**
 * Exit codes and error codes of the `capforge` CLI. Documented in docs/cli/README.md; changing one is a breaking change.
 *
 *   0  success
 *   1  INTERNAL            unexpected failure (a bug: re-run with --debug and report it)
 *   2  USAGE               bad command line (unknown command/flag, missing argument)
 *   3  ENVIRONMENT         this machine cannot do it yet (Node too old, target binary missing, sandbox unavailable,
 *                          a failed `doctor` check)
 *   4  NOT_FOUND           the thing you named does not exist (package, unsupported target)
 *   5  FAILED              it ran and the result is bad (validation failed, a demo check failed)
 */
import { CapforgeError } from "@capforge/engine";

export const EXIT = { OK: 0, INTERNAL: 1, USAGE: 2, ENVIRONMENT: 3, NOT_FOUND: 4, FAILED: 5 } as const;

const CODE_TO_EXIT: Record<string, number> = {
  USAGE: EXIT.USAGE,
  NODE_TOO_OLD: EXIT.ENVIRONMENT,
  TARGET_NOT_INSTALLED: EXIT.ENVIRONMENT,
  INTAKE_NOT_FOUND: EXIT.ENVIRONMENT,
  SANDBOX_UNAVAILABLE: EXIT.ENVIRONMENT,
  SANDBOX_FAILED: EXIT.ENVIRONMENT,
  DOCTOR_FAILED: EXIT.ENVIRONMENT,
  AUDIT_UNWRITABLE: EXIT.ENVIRONMENT,
  STATE_UNWRITABLE: EXIT.ENVIRONMENT,
  PACKAGE_NOT_FOUND: EXIT.NOT_FOUND,
  REGISTRY_NOT_FOUND: EXIT.NOT_FOUND,
  TARGET_UNSUPPORTED: EXIT.NOT_FOUND,
  VALIDATION_FAILED: EXIT.FAILED,
  PACKAGE_INTEGRITY: EXIT.FAILED,
  DEMO_FAILED: EXIT.FAILED,
};

export function exitCodeFor(code: string): number {
  return CODE_TO_EXIT[code] ?? EXIT.INTERNAL;
}

/** An error the CLI prints as `capforge: CODE: message` (plus optional hint lines) without a stack trace. */
export class CliError extends CapforgeError {
  readonly hints: string[];
  constructor(code: string, message: string, hints: string[] = []) {
    super(code, message);
    this.name = "CliError";
    this.hints = hints;
  }
}
