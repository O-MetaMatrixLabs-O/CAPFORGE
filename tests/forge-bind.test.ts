import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The dashboard has no authentication and shows registry and audit data, so it must listen on loopback only,
 * like the API. `next dev` / `next start` bind every interface unless a hostname is given.
 */
describe("Forge dashboard binding", () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, "../apps/forge/package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };

  it("dev and start scripts bind to 127.0.0.1", () => {
    for (const name of ["dev", "start"]) {
      expect(pkg.scripts[name], name).toMatch(/\s-H 127\.0\.0\.1(\s|$)/);
    }
  });

  it("no script binds a wildcard address", () => {
    for (const [name, cmd] of Object.entries(pkg.scripts)) {
      expect(cmd, name).not.toMatch(/0\.0\.0\.0|\s-H\s+::(\s|$)/);
    }
  });
});
