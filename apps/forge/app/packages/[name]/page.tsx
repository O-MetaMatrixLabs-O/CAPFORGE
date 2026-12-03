import type { Metadata } from "next";
import Link from "next/link";
import { API_URL, api } from "../../../lib/api";
import { COMMANDS } from "../../../lib/empty";
import { first, formatDate, formatDuration, formatTime, plural } from "../../../lib/format";
import { operationViews, schemaRows } from "../../../lib/packages";
import { permissionInfo } from "../../../lib/permissions";
import type { PackageDetail } from "../../../lib/types";
import {
  Badge,
  Card,
  Command,
  EmptyState,
  ErrorState,
  Hash,
  PageHeader,
  Path,
  PermissionBadge,
  Stat,
  StatusPill,
} from "../../_components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  return { title: (await params).name };
}

function Schema({ title, schema }: { title: string; schema: Record<string, unknown> }) {
  const rows = schemaRows(schema);
  return (
    <div>
      <h4>{title}</h4>
      {rows.length === 0 ? (
        <p className="small muted">No named properties (the schema is free-form or a single value).</p>
      ) : (
        <ul className="schema">
          {rows.map((r) => (
            <li key={r.name}>
              <code>{r.name}</code> <span className="muted">{r.type}</span>{" "}
              {r.required ? <Badge tone="neutral">required</Badge> : null}
              {r.description ? <div className="small muted">{r.description}</div> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function PackagePage({
  params,
  searchParams,
}: {
  params: Promise<{ name: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { name } = await params;
  const version = first((await searchParams).v);
  const res = await api<PackageDetail>(
    `/api/packages/${encodeURIComponent(name)}${version ? `?version=${encodeURIComponent(version)}` : ""}`,
  );

  if (!res.ok && res.status === 404) {
    return (
      <div className="page">
        <PageHeader title={name} />
        <Card>
          <EmptyState
            title={`${name}${version ? ` v${version}` : ""} is not installed.`}
            commands={[COMMANDS.forgeJq, COMMANDS.forgeSqlite]}
          >
            <Link href="/packages">Back to all packages</Link>
          </EmptyState>
        </Card>
      </div>
    );
  }
  if (!res.ok) {
    return (
      <div className="page">
        <PageHeader title={name} />
        <ErrorState what="This package" error={res.error} apiUrl={API_URL} />
      </div>
    );
  }

  const pkg = res.data;
  const meta = pkg.manifest.metadata;
  const views = operationViews(pkg);
  const sum = pkg.validation.summary;
  const files = Object.entries(pkg.integrity.files).sort(([a], [b]) => a.localeCompare(b));
  const gated = views.filter((v) => v.op.requiresApproval).length;

  return (
    <div className="page">
      <PageHeader
        title={meta.name}
        subtitle={
          <>
            {meta.description}{" "}
            <span className="muted">
              v{meta.version}, installed {formatDate(pkg.versions.find((v) => v.version === meta.version)?.installedAt)}
            </span>
          </>
        }
        aside={
          pkg.versions.length > 1 ? (
            <nav aria-label="Versions" className="versions">
              {pkg.versions.map((v) => (
                <Link
                  key={v.version}
                  href={`/packages/${meta.name}?v=${encodeURIComponent(v.version)}`}
                  className={`chip${v.version === meta.version ? " active" : ""}`}
                  {...(v.version === meta.version ? { "aria-current": "page" as const } : {})}
                >
                  v{v.version}
                </Link>
              ))}
            </nav>
          ) : null
        }
      />
      <p className="crumbs small">
        <Link href="/packages">Packages</Link> / {meta.name}
      </p>

      <div className="stats">
        <Stat label="Operations" value={views.length} hint={`${gated} need approval`} />
        <Stat
          label="Validation"
          value={`${sum.passed}/${sum.total}`}
          hint={`ran ${formatTime(pkg.validation.ranAt)}`}
          tone={sum.total === 0 ? "warn" : sum.failed === 0 ? "ok" : "bad"}
        />
        <Stat
          label="Integrity"
          value={pkg.integrity.verified ? "Verified" : "Failed"}
          hint={`${plural(files.length, "file")}, ${pkg.integrity.algorithm}`}
          tone={pkg.integrity.verified ? "ok" : "bad"}
        />
        <Stat
          label="Tool"
          value={pkg.manifest.target.name}
          hint={`${pkg.manifest.target.version ?? "unknown version"} · ${pkg.manifest.target.license}`}
        />
      </div>

      <Card title="Binary pin and integrity" id="pin">
        <dl className="facts">
          <dt>Executable</dt>
          <dd>
            <Path value={pkg.capabilityMap.target.executablePath} />
          </dd>
          <dt>SHA-256</dt>
          <dd>
            <code className="path">{pkg.manifest.target.executableSha256 ?? "not recorded"}</code>
          </dd>
          <dt>Package location</dt>
          <dd>
            <Path value={pkg.location} />
          </dd>
        </dl>
        <p className="small muted">
          Before every call the harness checks that the executable still has this hash. The file checksums prove the
          package was not changed after it was built; they do not say who built it, because packages are not signed yet.
          Only serve packages you forged yourself.
        </p>
        <details>
          <summary>Checksums of all {files.length} files</summary>
          <ul className="files">
            {files.map(([path, digest]) => (
              <li key={path}>
                <code>{path}</code> <Hash value={digest} length={16} />
              </li>
            ))}
          </ul>
        </details>
      </Card>

      <Card
        title="Operations"
        id="operations"
        aside={<span className="small muted">{plural(views.length, "operation")}</span>}
      >
        <ul className="ops-list">
          {views.map(({ op, tone, cases, casesPassed, caseState }) => (
            <li key={op.id}>
              <details className={`op op-${tone}`}>
                <summary>
                  <span className="op-id">
                    <code>{op.id}</code>
                  </span>
                  <span className="op-title">{op.title}</span>
                  <span className="badges">
                    {op.permissions.map((p) => (
                      <PermissionBadge key={p} cls={p} />
                    ))}
                    {op.requiresApproval ? (
                      <Badge tone="warn">needs approval</Badge>
                    ) : (
                      <Badge tone="neutral">no approval</Badge>
                    )}
                    <Badge tone={caseState === "all-pass" ? "ok" : caseState === "none" ? "warn" : "bad"}>
                      {caseState === "none" ? "no cases" : `${casesPassed}/${cases.length} cases`}
                    </Badge>
                    <StatusPill status={op.status === "verified" ? "Verified" : "Inferred"} />
                  </span>
                </summary>
                <div className="op-body">
                  <p>{op.description}</p>
                  <p className="small">
                    {op.permissions.map((p) => permissionInfo(p).summary).join(" ")}
                    {op.requiresApproval
                      ? " The REST API always refuses it; an MCP client gets it only with an explicit grant and pre-approval on the server."
                      : ""}
                  </p>
                  {op.sideEffects.length > 0 ? (
                    <>
                      <h4>Side effects</h4>
                      <ul>
                        {op.sideEffects.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                  <div className="two-col schemas">
                    <Schema title="Input" schema={op.input} />
                    <Schema title="Output" schema={op.output} />
                  </div>
                  <h4>Validation cases</h4>
                  {cases.length === 0 ? (
                    <p className="small muted">
                      No validation case covers this operation, so it is not proven to work.
                    </p>
                  ) : (
                    <ul className="cases">
                      {cases.map((c) => (
                        <li key={c.name}>
                          <Badge tone={c.passed ? "ok" : "bad"}>{c.passed ? "pass" : "fail"}</Badge> {c.name}{" "}
                          <span className="muted small">{formatDuration(c.durationMs)}</span>
                          {c.detail ? <div className="small muted">{c.detail}</div> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>

      {pkg.capabilityMap.limitations.length > 0 ? (
        <Card title="Known limitations" id="limitations">
          <ul>
            {pkg.capabilityMap.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="Use this package" id="use">
        <p className="small muted">Run these in a terminal. This page cannot run tools.</p>
        <Command>{COMMANDS.mcpConfig(meta.name)}</Command>
        <Command>{COMMANDS.serve(meta.name)}</Command>
      </Card>
    </div>
  );
}
