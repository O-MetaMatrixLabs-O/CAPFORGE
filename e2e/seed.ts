/**
 * Builds a throwaway CAPFORGE state directory for the dashboard end-to-end tests, using the real CLI and the real
 * REST handlers (no mocked data): `node e2e/seed.ts <seeded|tampered|empty> <dir>`.
 *   seeded    a forged jq package plus real calls: allowed, refused by policy and failed ones
 *   tampered  the same, then one audit record is edited so the hash chain no longer verifies
 *   empty     an empty state directory (a fresh install)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildApp } from "../apps/server/src/app.ts";

const [mode, home] = process.argv.slice(2);
if (!(mode === "seeded" || mode === "tampered" || mode === "empty") || !home) {
  console.error("usage: node e2e/seed.ts <seeded|tampered|empty> <dir>");
  process.exit(2);
}
const dir = resolve(home);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

if (mode !== "empty") {
  const cli = resolve(import.meta.dirname, "../apps/cli/src/bin/capforge.ts");
  execFileSync(process.execPath, [cli, "forge", "jq"], {
    env: { ...process.env, CAPFORGE_HOME: dir },
    stdio: ["ignore", "ignore", "inherit"],
  });

  const app = await buildApp({ home: dir, restAllowedPermissions: ["read"] });
  const call = (operation: string, input: unknown) =>
    app.inject({
      method: "POST",
      url: `/api/packages/jq-capabilities/operations/${operation}/invoke`,
      payload: { input },
    });
  await call("jq.version", {});
  await call("jq.eval", { filter: "map(.n) | add", input: [{ n: 1 }, { n: 41 }] });
  await call("jq.eval", { filter: 'import "x" as x; .', input: 1 }); // refused by the filter guard
  await call("jq.eval_to_artifact", { filter: ".", input: 1, artifactName: "a.json" }); // write: refused by policy
  await app.close();

  if (mode === "tampered") {
    const file = join(dir, "audit", "rest.jsonl");
    const lines = readFileSync(file, "utf8").trimEnd().split("\n");
    lines[1] = (lines[1] as string).replace('"jq.eval"', '"jq.EVAL"');
    writeFileSync(file, `${lines.join("\n")}\n`);
  }
}
console.log(`seeded ${mode} state in ${dir}`);
