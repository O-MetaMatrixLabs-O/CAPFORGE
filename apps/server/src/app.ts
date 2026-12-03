/**
 * CAPFORGE Control Plane API. Single process, localhost-only by default (see ADR-0003, THREAT_MODEL.md).
 * No authentication yet: the API must not be exposed beyond the loopback interface (Planned: tokens/OIDC).
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { jqProfile } from "@capforge/adapter-jq";
import { DEMO_DB, seedSqliteWorkspace, sqlite3Profile } from "@capforge/adapter-sqlite3";
import {
  type AdapterProfile,
  type CapabilityMap,
  PermissionClass,
  type ValidationReport,
} from "@capforge/capability-spec";
import {
  CapforgeError,
  compilePackage,
  forgeLocalCli,
  Harness,
  JsonlAuditLog,
  type LoadedPackage,
  newId,
  Policy,
  sandboxStatus,
  stateHome,
} from "@capforge/engine";
import { FileRegistry } from "@capforge/registry";
import Fastify, { type FastifyInstance } from "fastify";
import { buildAuditView } from "./audit-view.ts";
import { environmentView } from "./environment.ts";

export interface ServerConfig {
  home: string;
  /** Permission classes the REST surface may execute. Default: read only. */
  restAllowedPermissions: PermissionClass[];
  logger?: boolean;
}

interface TargetRecord {
  id: string;
  adapter: string;
  createdAt: string;
  map: CapabilityMap;
  report: ValidationReport;
  packageName?: string;
  workspaceDir?: string;
}

const ADAPTERS: Record<string, AdapterProfile> = { jq: jqProfile, sqlite3: sqlite3Profile };
const STATUS_FILE = resolve(import.meta.dirname, "../../../docs/implementation-status.json");

export function configFromEnv(): ServerConfig {
  return {
    // The same state directory as the `capforge` CLI (~/.capforge/cli), so what `capforge forge` installs and what
    // `capforge serve` audits is what the dashboard shows. CAPFORGE_HOME overrides both.
    home: stateHome("cli"),
    restAllowedPermissions: (process.env.CAPFORGE_REST_ALLOW ?? "read")
      .split(",")
      .map((p) => PermissionClass.parse(p.trim())),
    logger: true,
  };
}

export async function buildApp(config: ServerConfig): Promise<FastifyInstance> {
  const app = Fastify({ logger: config.logger ?? false, bodyLimit: 1024 * 1024 });
  const registry = new FileRegistry(join(config.home, "registry"));
  const auditPath = join(config.home, "audit", "rest.jsonl");
  const audit = new JsonlAuditLog(auditPath);
  const targets = new Map<string, TargetRecord>();
  const harnesses = new Map<string, { version: string; harness: Harness }>();

  /** Fastify's own client errors (bad JSON, wrong content type, body too large, ...) mapped to stable codes. */
  const CLIENT_ERROR_CODES: Record<string, { status: number; code: string }> = {
    FST_ERR_CTP_INVALID_JSON_BODY: { status: 400, code: "INVALID_JSON" },
    FST_ERR_CTP_EMPTY_JSON_BODY: { status: 400, code: "INVALID_JSON" },
    FST_ERR_CTP_INVALID_CONTENT_LENGTH: { status: 400, code: "INVALID_REQUEST" },
    FST_ERR_CTP_INVALID_MEDIA_TYPE: { status: 415, code: "UNSUPPORTED_MEDIA_TYPE" },
    FST_ERR_CTP_BODY_TOO_LARGE: { status: 413, code: "BODY_TOO_LARGE" },
  };
  const STATUS_CODES: Record<number, string> = {
    400: "INVALID_REQUEST",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    408: "REQUEST_TIMEOUT",
    413: "BODY_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA_TYPE",
  };

  // JSON API: Fastify also parses text/plain into a string by default, which would turn a wrong content type
  // into a confusing schema error. Removing it makes anything but application/json a clean 415.
  app.removeContentTypeParser("text/plain");

  app.setNotFoundHandler((req, reply) =>
    reply
      .status(404)
      .send({ error: { code: "NOT_FOUND", message: `no route for ${req.method} ${req.url.split("?")[0]}` } }),
  );

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string; validation?: unknown }, _req, reply) => {
    if (err instanceof CapforgeError) {
      const status = err.code.endsWith("NOT_FOUND") ? 404 : err.code === "REGISTRY_CONFLICT" ? 409 : 400;
      return reply.status(status).send({ error: { code: err.code, message: err.message } });
    }
    if (err.validation) return reply.status(400).send({ error: { code: "INVALID_REQUEST", message: err.message } });
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      const mapped = (err.code && CLIENT_ERROR_CODES[err.code]) || {
        status,
        code: STATUS_CODES[status] ?? "INVALID_REQUEST",
      };
      app.log.info({ code: err.code, status: mapped.status }, "client error");
      return reply.status(mapped.status).send({ error: { code: mapped.code, message: err.message } });
    }
    app.log.error(err);
    return reply.status(500).send({ error: { code: "INTERNAL", message: "internal error" } });
  });

  app.get("/api/health", async () => {
    const sb = sandboxStatus();
    return {
      status: "ok",
      service: "capforge-server",
      version: "0.1.0",
      sandbox: { mode: sb.mode, available: sb.available, detail: sb.detail },
      platform: process.platform,
    };
  });

  app.get("/api/environment", async () => environmentView(config.home));

  app.get("/api/status", async () => JSON.parse(await readFile(STATUS_FILE, "utf8")) as unknown);

  app.get("/api/adapters", async () =>
    Object.values(ADAPTERS).map((p) => ({
      id: p.id,
      version: p.version,
      target: p.target,
      operations: p.operations.map((o) => o.id),
    })),
  );

  app.post<{ Body: { adapter: string } }>(
    "/api/targets",
    {
      schema: {
        body: {
          type: "object",
          required: ["adapter"],
          additionalProperties: false,
          properties: { adapter: { type: "string", maxLength: 64 } },
        },
      },
    },
    async (req, reply) => {
      // Intake is restricted to installed adapter profiles: the API never executes arbitrary submitted binaries.
      const profile = ADAPTERS[req.body.adapter];
      if (!profile) throw new CapforgeError("ADAPTER_NOT_FOUND", `no adapter profile named ${req.body.adapter}`);
      const id = newId("tgt");
      const workspaceDir = join(config.home, "workspaces", id);
      await mkdir(workspaceDir, { recursive: true });
      const { map, report } = await forgeLocalCli(profile, {
        workspaceDir,
        prepareWorkspace: req.body.adapter === "sqlite3" ? seedSqliteWorkspace : undefined,
      });
      const rec: TargetRecord = {
        id,
        adapter: req.body.adapter,
        createdAt: new Date().toISOString(),
        map,
        report,
        workspaceDir,
      };
      targets.set(rec.id, rec);
      return reply.status(201).send(summarize(rec));
    },
  );

  app.get("/api/targets", async () => [...targets.values()].map(summarize));

  app.get<{ Params: { id: string } }>("/api/targets/:id", async (req) => {
    const rec = targets.get(req.params.id);
    if (!rec) throw new CapforgeError("TARGET_NOT_FOUND", "unknown target");
    return { ...summarize(rec), capabilityMap: rec.map, validation: rec.report };
  });

  app.post<{ Params: { id: string } }>("/api/targets/:id/package", async (req, reply) => {
    const rec = targets.get(req.params.id);
    if (!rec) throw new CapforgeError("TARGET_NOT_FOUND", "unknown target");
    const name = `${rec.map.target.name}-capabilities`;
    // Version allocation, compile and install happen under the registry build lock so parallel requests (or
    // another server process on the same state directory) cannot allocate the same version or build directory.
    const { entry, workspace } = await registry.withBuildLock(async () => {
      const version = await registry.nextVersion(name);
      const outDir = join(config.home, "build-packages", `${name}-${version}-${randomUUID()}`);
      try {
        const pkg = await compilePackage({
          map: rec.map,
          report: rec.report,
          cases: ADAPTERS[rec.adapter]?.cases ?? [],
          outDir,
          name,
          version,
          description: `CAPFORGE capability package for ${rec.map.target.name}`,
        });
        const installed = await registry.install(pkg.dir);
        // The package's workspace is the directory its harness serves. Seed it once (never overwrite existing
        // data) so operations that need a database work out of the box.
        const workspaceDir = join(config.home, "workspaces", name);
        await mkdir(workspaceDir, { recursive: true });
        if (rec.adapter === "sqlite3" && !existsSync(join(workspaceDir, DEMO_DB))) {
          await seedSqliteWorkspace(workspaceDir, DEMO_DB, rec.map.target.executablePath);
        }
        return { entry: installed, workspace: workspaceDir };
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });
    rec.packageName = name;
    return reply.status(201).send({ ...entry, workspace });
  });

  app.get("/api/packages", async () => registry.list());

  app.get<{ Params: { name: string }; Querystring: { version?: string } }>("/api/packages/:name", async (req) => {
    const pkg = await registry.get(req.params.name, req.query.version);
    const entries = (await registry.list()).filter((e) => e.name === req.params.name);
    const sums = JSON.parse(await readFile(join(pkg.dir, "checksums.json"), "utf8")) as {
      algorithm: string;
      files: Record<string, string>;
    };
    return {
      manifest: pkg.manifest,
      capabilityMap: pkg.map,
      validation: pkg.report,
      // The package was integrity-checked by the registry on load (every file listed, digests match).
      integrity: { algorithm: sums.algorithm, verified: true, files: sums.files },
      location: pkg.dir,
      versions: entries.map((e) => ({ version: e.version, installedAt: e.installedAt })),
    };
  });

  /**
   * REST has no approval flow yet: the API is unauthenticated, so a caller-supplied `approved` flag would be
   * self-approval. Operations that need approval are therefore always refused here (APPROVAL_REQUIRED, 403),
   * and a body that tries to send `approved` is rejected loudly instead of being ignored.
   */
  app.post<{ Params: { name: string; operationId: string }; Body: { input?: unknown } }>(
    "/api/packages/:name/operations/:operationId/invoke",
    {
      preValidation: async (req, reply) => {
        const body = req.body;
        if (body && typeof body === "object" && "approved" in body) {
          return reply.status(400).send({
            error: {
              code: "APPROVAL_NOT_SUPPORTED",
              message:
                "the REST API does not accept an 'approved' field: callers cannot approve their own requests. " +
                "Operations that need approval cannot be invoked over REST until an approval flow exists.",
            },
          });
        }
        return undefined;
      },
      schema: {
        body: { type: "object", additionalProperties: false, properties: { input: {} } },
      },
    },
    async (req, reply) => {
      const harness = await harnessFor(req.params.name);
      const res = await harness.invoke(req.params.operationId, req.body.input ?? {}, {
        principal: `rest:${req.ip}`,
        channel: "rest",
        approved: false,
      });
      if (res.ok) return res;
      if (res.error.code === "APPROVAL_REQUIRED") {
        return reply.status(403).send({
          ...res,
          error: {
            code: "APPROVAL_REQUIRED",
            message:
              `${res.error.message}; operations that need approval cannot be invoked over REST ` +
              "(no approval flow exists yet and the API cannot trust a caller-supplied approval)",
          },
        });
      }
      const status = ["NOT_GRANTED", "PERMISSION_CLASS_DENIED"].includes(res.error.code)
        ? 403
        : res.error.code === "UNKNOWN_OPERATION"
          ? 404
          : 422;
      return reply.status(status).send(res);
    },
  );

  app.get<{ Querystring: { limit?: string } }>("/api/audit", async (req) => {
    const limit = Math.min(Math.max(Number(req.query.limit ?? 50) || 50, 1), 500);
    return buildAuditView(join(config.home, "audit"), limit);
  });

  /**
   * Harness for the latest installed version of a package. The cache is keyed by the version it was built from,
   * so installing a newer version (from this server, another process, or the registry CLI) is picked up on the
   * next call instead of serving a stale package.
   */
  async function harnessFor(name: string): Promise<Harness> {
    const entry = await registry.latest(name);
    if (!entry) throw new CapforgeError("REGISTRY_NOT_FOUND", `${name} is not installed`);
    const cached = harnesses.get(name);
    if (cached && cached.version === entry.version) return cached.harness;
    const pkg: LoadedPackage = await registry.get(name, entry.version);
    const workspaceDir = join(config.home, "workspaces", name);
    await mkdir(workspaceDir, { recursive: true });
    const harness = new Harness({
      map: pkg.map,
      policy: new Policy({ grants: "*", allowedPermissions: config.restAllowedPermissions }),
      audit,
      artifactDir: join(config.home, "artifacts", name),
      workspaceDir,
    });
    harnesses.set(name, { version: entry.version, harness });
    return harness;
  }

  return app;
}

function summarize(rec: TargetRecord) {
  return {
    id: rec.id,
    adapter: rec.adapter,
    createdAt: rec.createdAt,
    target: rec.map.target,
    operations: rec.map.operations.map((o) => ({
      id: o.id,
      title: o.title,
      status: o.status,
      confidence: o.confidence,
      permissions: o.permissions,
    })),
    notExposed: rec.map.notExposed.length,
    evidence: rec.map.evidence.length,
    validation: rec.report.summary,
    packageName: rec.packageName ?? null,
  };
}
