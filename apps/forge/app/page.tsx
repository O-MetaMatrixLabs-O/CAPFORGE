import type { Metadata } from "next";
import Link from "next/link";
import { API_URL, api } from "../lib/api";
import { describeChain, filterRecords, NO_FILTERS } from "../lib/audit";
import { COMMANDS } from "../lib/empty";
import { formatDate, plural } from "../lib/format";
import { sortPackages, summarizePackage } from "../lib/packages";
import type { AuditView, Environment, Health, RegistryEntry } from "../lib/types";
import { AuditTable } from "./_components/audit-table";
import { ChainBanner } from "./_components/chain-banner";
import { Badge, Card, EmptyState, ErrorState, Hash, PageHeader, PermissionBadge, Stat } from "./_components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overview" };

/** Only the newest version of each package is summarised on the overview. */
function latestPerName(entries: RegistryEntry[]): RegistryEntry[] {
  const seen = new Set<string>();
  return sortPackages(entries).filter((e) => {
    if (seen.has(e.name)) return false;
    seen.add(e.name);
    return true;
  });
}

export default async function Overview() {
  const [health, env, packages, audit] = await Promise.all([
    api<Health>("/api/health"),
    api<Environment>("/api/environment"),
    api<RegistryEntry[]>("/api/packages"),
    api<AuditView>("/api/audit?limit=200"),
  ]);

  const latest = packages.ok ? latestPerName(packages.data).map(summarizePackage) : [];
  const ops = latest.reduce((n, p) => n + p.operationCount, 0);
  const verified = latest.reduce((n, p) => n + p.verifiedCount, 0);
  const casesPassed = latest.reduce((n, p) => n + p.validation.passed, 0);
  const casesTotal = latest.reduce((n, p) => n + p.validation.total, 0);

  const header = (
    <PageHeader
      title="Overview"
      subtitle="What CAPFORGE has on this machine right now. Every number comes from the API; nothing is simulated."
      aside={
        health.ok ? <Badge tone="ok">API online · v{health.data.version}</Badge> : <Badge tone="bad">API offline</Badge>
      }
    />
  );

  // One clear message beats four identical ones when nothing answered.
  if (!health.ok && !env.ok && !packages.ok && !audit.ok) {
    return (
      <div className="page">
        {header}
        <ErrorState what="The CAPFORGE API" error={health.error} apiUrl={API_URL} />
      </div>
    );
  }

  return (
    <div className="page">
      {header}

      {!health.ok ? <ErrorState what="The CAPFORGE API" error={health.error} apiUrl={API_URL} /> : null}

      <div className="stats">
        <Stat
          label="Packages"
          value={packages.ok ? latest.length : "—"}
          hint={packages.ok ? (latest.length === 0 ? "none installed" : "latest versions") : "unavailable"}
        />
        <Stat
          label="Operations verified"
          value={packages.ok ? `${verified}/${ops}` : "—"}
          hint="against the real tool"
          {...(packages.ok && ops > 0 ? { tone: verified === ops ? ("ok" as const) : ("warn" as const) } : {})}
        />
        <Stat
          label="Validation cases passed"
          value={packages.ok ? `${casesPassed}/${casesTotal}` : "—"}
          hint="hand-written cases"
          {...(packages.ok && casesTotal > 0
            ? { tone: casesPassed === casesTotal ? ("ok" as const) : ("bad" as const) }
            : {})}
        />
        <Stat
          label="Sandbox"
          value={
            health.ok
              ? health.data.sandbox.mode === "off"
                ? "OFF"
                : health.data.sandbox.available
                  ? "On"
                  : "Unavailable"
              : "—"
          }
          hint={health.ok ? (health.data.sandbox.detail ?? "") : "unavailable"}
          {...(health.ok
            ? {
                tone:
                  health.data.sandbox.mode !== "off" && health.data.sandbox.available
                    ? ("ok" as const)
                    : ("warn" as const),
              }
            : {})}
        />
      </div>

      <Card title="Packages" aside={<Link href="/packages">All packages</Link>} id="packages">
        {!packages.ok ? (
          <ErrorState what="The package registry" error={packages.error} apiUrl={API_URL} />
        ) : latest.length === 0 ? (
          <EmptyState
            title="No packages installed yet."
            commands={[COMMANDS.doctor, COMMANDS.forgeJq, COMMANDS.forgeSqlite]}
          >
            Check this machine, then forge a package. It is validated against the real tool before it is installed.
          </EmptyState>
        ) : (
          <ul className="rows">
            {latest.map((p) => (
              <li key={p.key} className="row">
                <div>
                  <Link href={`/packages/${p.name}`} className="row-title">
                    {p.name}
                  </Link>{" "}
                  <span className="muted">v{p.version}</span>
                  <div className="small muted">
                    {p.target} {p.targetVersion} · {plural(p.operationCount, "operation")} · pin <Hash value={p.pin} />{" "}
                    · installed {formatDate(p.installedAt)}
                  </div>
                </div>
                <div className="row-end">
                  <div className="badges">
                    {p.classes.map((c) => (
                      <PermissionBadge key={c} cls={c} />
                    ))}
                  </div>
                  <Badge tone={p.validationTone}>
                    {p.validation.passed}/{p.validation.total} cases
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Recent activity" aside={<Link href="/activity">All activity</Link>} id="activity">
        {!audit.ok ? (
          <ErrorState what="The audit log" error={audit.error} apiUrl={API_URL} />
        ) : (
          <>
            {audit.data.records.length > 0 || describeChain(audit.data).level !== "empty" ? (
              <ChainBanner state={describeChain(audit.data)} />
            ) : null}
            {audit.data.records.length === 0 ? (
              <EmptyState title="No tool calls recorded yet.">
                Every call that reaches a tool is recorded here, including refusals. Connect an AI client to a package (
                <code>{COMMANDS.mcpConfig("<package>")}</code>) or call the REST API, then reload.
              </EmptyState>
            ) : (
              <AuditTable records={filterRecords(audit.data.records, NO_FILTERS).slice(0, 8)} compact />
            )}
          </>
        )}
      </Card>

      <Card title="This machine" id="environment">
        {!env.ok ? (
          <ErrorState what="Environment checks" error={env.error} apiUrl={API_URL} />
        ) : (
          <>
            <p className="small muted">
              {env.data.platform} {env.data.arch} · Node {env.data.node}
            </p>
            <ul className="checks">
              {env.data.checks.map((c) => (
                <li key={c.id}>
                  <Badge tone={c.level === "ok" ? "ok" : c.level === "warn" ? "warn" : "bad"}>{c.level}</Badge>
                  <div>
                    {c.message}
                    {c.hint ? <div className="small muted">{c.hint}</div> : null}
                  </div>
                </li>
              ))}
            </ul>
            <p className="small muted">
              These are quick, read-only checks. <code>capforge doctor</code> goes further, for example it starts the
              sandbox once to prove it works.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
