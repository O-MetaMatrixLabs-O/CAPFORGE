import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";

describe("control plane API", () => {
  it("runs the full flow: target -> package -> invoke -> audit", async () => {
    const app = await buildApp({
      home: await mkdtemp(join(tmpdir(), "capforge-srv-")),
      restAllowedPermissions: ["read"],
    });
    expect((await app.inject({ method: "GET", url: "/api/health" })).json()).toMatchObject({ status: "ok" });

    const bad = await app.inject({ method: "POST", url: "/api/targets", payload: { adapter: "/bin/sh" } });
    expect(bad.statusCode).toBe(404);
    expect(bad.json().error.code).toBe("ADAPTER_NOT_FOUND");

    const t = await app.inject({ method: "POST", url: "/api/targets", payload: { adapter: "jq" } });
    expect(t.statusCode).toBe(201);
    const target = t.json();
    expect(target.validation.failed).toBe(0);

    const p = await app.inject({ method: "POST", url: `/api/targets/${target.id}/package` });
    expect(p.statusCode).toBe(201);
    expect(p.json().name).toBe("jq-capabilities");

    const ok = await app.inject({
      method: "POST",
      url: "/api/packages/jq-capabilities/operations/jq.eval/invoke",
      payload: { input: { filter: ".[0]", input: ["first"] } },
    });
    expect(ok.json()).toMatchObject({ ok: true, output: { results: ["first"] } });

    const denied = await app.inject({
      method: "POST",
      url: "/api/packages/jq-capabilities/operations/jq.eval_to_artifact/invoke",
      payload: { input: { filter: ".", artifactName: "x.json" } },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().error.code).toBe("PERMISSION_CLASS_DENIED");

    const audit = (await app.inject({ method: "GET", url: "/api/audit" })).json();
    expect(audit.total).toBe(2);
    expect(audit.chain.valid).toBe(true);

    const status = (await app.inject({ method: "GET", url: "/api/status" })).json();
    expect(Array.isArray(status.items)).toBe(true);
    await app.close();
  });

  async function forgedApp(restAllowedPermissions: ("read" | "write")[]) {
    const home = await mkdtemp(join(tmpdir(), "capforge-srv-"));
    const app = await buildApp({ home, restAllowedPermissions });
    const t = (await app.inject({ method: "POST", url: "/api/targets", payload: { adapter: "jq" } })).json();
    await app.inject({ method: "POST", url: `/api/targets/${t.id}/package` });
    return { app, home };
  }
  const invoke = "/api/packages/jq-capabilities/operations";

  it("REST cannot self-approve: approval-gated operations are refused even when the write class is allowed", async () => {
    const { app, home } = await forgedApp(["read", "write"]);
    const res = await app.inject({
      method: "POST",
      url: `${invoke}/jq.eval_to_artifact/invoke`,
      payload: { input: { filter: ".", input: 1, artifactName: "nope.json" } },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("APPROVAL_REQUIRED");
    expect(res.json().error.message).toMatch(/cannot be invoked over REST/);
    expect(existsSync(join(home, "artifacts", "jq-capabilities", "nope.json"))).toBe(false);
    await app.close();
  });

  it("rejects a request body that carries an 'approved' field with a clear error, and runs nothing", async () => {
    const { app, home } = await forgedApp(["read", "write"]);
    for (const approved of [true, false]) {
      const res = await app.inject({
        method: "POST",
        url: `${invoke}/jq.eval_to_artifact/invoke`,
        payload: { approved, input: { filter: ".", input: 1, artifactName: "self.json" } },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("APPROVAL_NOT_SUPPORTED");
      expect(res.json().error.message).toMatch(/cannot approve their own requests/);
    }
    expect(existsSync(join(home, "artifacts", "jq-capabilities", "self.json"))).toBe(false);
    // also refused on a read-only operation: the field is never silently ignored
    const readOnly = await app.inject({
      method: "POST",
      url: `${invoke}/jq.eval/invoke`,
      payload: { approved: true, input: { filter: ".", input: 1 } },
    });
    expect(readOnly.statusCode).toBe(400);
    await app.close();
  });

  it("rejects jq module imports over REST (filter guard)", async () => {
    const { app } = await forgedApp(["read"]);
    const res = await app.inject({
      method: "POST",
      url: `${invoke}/jq.eval/invoke`,
      payload: { input: { filter: 'import "x" as $d {search:"/tmp"}; $d', nullInput: true } },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe("FILTER_DENIED");
    await app.close();
  });
});
