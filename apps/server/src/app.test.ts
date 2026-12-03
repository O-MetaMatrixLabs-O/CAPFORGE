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
      payload: { input: { filter: ".", artifactName: "x.json" }, approved: true },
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
});
