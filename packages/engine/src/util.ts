import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(path)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });
}

/** Deterministic JSON: object keys sorted recursively. Used for hashing and reproducible artifacts. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Typed engine error with a stable machine-readable code. */
export class CapforgeError extends Error {
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;
  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "CapforgeError";
    this.code = code;
    this.details = details;
  }
}

/**
 * Stable, absolute state directory for long-running CAPFORGE processes (audit logs, artifacts, registry).
 * `CAPFORGE_HOME` wins when set (relative values are resolved once, against the current directory);
 * otherwise `~/.capforge/<component>`. It never depends on the directory the process happens to start in,
 * which matters for MCP servers launched by desktop clients from arbitrary working directories.
 */
export function stateHome(
  component: "server" | "mcp" | "cli",
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
): string {
  const configured = env.CAPFORGE_HOME?.trim();
  if (configured) return isAbsolute(configured) ? resolve(configured) : resolve(process.cwd(), configured);
  return join(home, ".capforge", component);
}
