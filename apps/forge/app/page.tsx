import { API_URL, type AuditView, api, type RegistryEntry, type StatusDoc } from "./api";

export const dynamic = "force-dynamic";

const STATUS_ORDER = [
  "Verified",
  "Tested",
  "Implemented",
  "In development",
  "In research",
  "Planned",
  "Deferred",
  "Unsupported",
];

function Pill({ value }: { value: string }) {
  return <span className={`pill pill-${value.toLowerCase().replace(/\s+/g, "-")}`}>{value}</span>;
}

function Unavailable({ what, error }: { what: string; error: string }) {
  return (
    <div className="state state-error" role="alert">
      <strong>{what} unavailable.</strong> The control-plane API at <code>{API_URL}</code> did not respond ({error}).
      Start it with <code>pnpm server</code>.
    </div>
  );
}

export default async function Overview() {
  const [health, status, packages, audit] = await Promise.all([
    api<{ status: string; version: string }>("/api/health"),
    api<StatusDoc>("/api/status"),
    api<RegistryEntry[]>("/api/packages"),
    api<AuditView>("/api/audit?limit=15"),
  ]);

  const counts = status.ok
    ? STATUS_ORDER.map((s) => ({ s, n: status.data.items.filter((i) => i.status === s).length })).filter((c) => c.n > 0)
    : [];

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Forge Overview</h1>
          <p className="muted">Live state of this CAPFORGE instance. Nothing on this page is simulated.</p>
        </div>
        <div className={`health ${health.ok ? "health-ok" : "health-down"}`}>
          <span className="dot" aria-hidden />
          {health.ok ? `API online · v${health.data.version}` : "API offline"}
        </div>
      </header>

      <section className="card">
        <h2>Capability packages</h2>
        {!packages.ok ? (
          <Unavailable what="Registry" error={packages.error} />
        ) : packages.data.length === 0 ? (
          <div className="state state-empty">
            No packages installed yet. Forge one with{" "}
            <code>
              POST /api/targets {"{"}"adapter":"jq"{"}"}
            </code>{" "}
            then <code>POST /api/targets/:id/package</code>, or run <code>pnpm demo</code>.
          </div>
        ) : (
          <div className="grid">
            {packages.data.map((p) => (
              <article key={`${p.name}@${p.version}`} className="pkg">
                <div className="pkg-head">
                  <h3>
                    {p.name} <span className="muted">v{p.version}</span>
                  </h3>
                  <span className="muted">
                    {p.target.name} {p.target.version} · {p.target.license}
                  </span>
                </div>
                <p className="muted small">
                  Validation {p.validation.passed}/{p.validation.total} · pin{" "}
                  <code>{p.target.executableSha256?.slice(0, 12)}…</code>
                </p>
                <ul className="ops">
                  {p.operations.map((o) => (
                    <li key={o.id}>
                      <code>{o.id}</code>
                      <span className="perm">{o.permissions.join(",")}</span>
                      {o.requiresApproval && <span className="perm perm-gate">approval</span>}
                      <Pill value={o.status === "verified" ? "Verified" : "Inferred"} />
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Execution audit</h2>
          {audit.ok && (
            <span className={audit.data.chain.valid ? "chain-ok" : "chain-bad"}>
              hash chain {audit.data.chain.valid ? "verified" : `broken at #${audit.data.chain.brokenAt}`} ·{" "}
              {audit.data.total} records
            </span>
          )}
        </div>
        {!audit.ok ? (
          <Unavailable what="Audit log" error={audit.error} />
        ) : audit.data.records.length === 0 ? (
          <div className="state state-empty">No REST invocations recorded yet.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Time (UTC)</th>
                <th>Principal</th>
                <th>Operation</th>
                <th>Decision</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {audit.data.records.map((r) => (
                <tr key={r.id}>
                  <td>{r.seq}</td>
                  <td className="mono">{r.timestamp.replace("T", " ").slice(0, 19)}</td>
                  <td>{r.principal}</td>
                  <td>
                    <code>{r.operationId}</code>
                  </td>
                  <td className={r.decision === "allowed" ? "ok" : "bad"}>{r.decision}</td>
                  <td className={r.outcome?.ok ? "ok" : "bad"}>
                    {r.outcome?.ok ? `ok · ${r.outcome.durationMs} ms` : (r.outcome?.errorCode ?? r.reason ?? "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Implementation status</h2>
          <div className="counts">
            {counts.map((c) => (
              <span key={c.s}>
                <Pill value={c.s} /> {c.n}
              </span>
            ))}
          </div>
        </div>
        {!status.ok ? (
          <Unavailable what="Status matrix" error={status.error} />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Area</th>
                <th>Feature</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {status.data.items.map((i) => (
                <tr key={`${i.area}-${i.feature}`}>
                  <td className="muted">{i.area}</td>
                  <td>{i.feature}</td>
                  <td>
                    <Pill value={i.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
