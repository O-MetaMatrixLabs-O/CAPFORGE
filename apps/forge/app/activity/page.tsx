import type { Metadata } from "next";
import Link from "next/link";
import { API_URL, api } from "../../lib/api";
import { describeChain, filterRecords, hasFilters, parseAuditFilters } from "../../lib/audit";
import { COMMANDS } from "../../lib/empty";
import { plural } from "../../lib/format";
import type { AuditView } from "../../lib/types";
import { AuditTable } from "../_components/audit-table";
import { ChainBanner } from "../_components/chain-banner";
import { Badge, Card, EmptyState, ErrorState, PageHeader, Path, ScrollRegion } from "../_components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Activity" };

const LIMIT = 200;

function Select({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: [string, string][];
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue={value}>
        <option value="">Any</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

export default async function Activity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseAuditFilters(await searchParams);
  const audit = await api<AuditView>(`/api/audit?limit=${LIMIT}`);

  return (
    <div className="page">
      <PageHeader
        title="Activity"
        subtitle="Every call that reached a tool, including the ones policy refused. Newest first."
      />

      {!audit.ok ? (
        <ErrorState what="The audit log" error={audit.error} apiUrl={API_URL} />
      ) : (
        <ActivityBody audit={audit.data} filters={filters} />
      )}
    </div>
  );
}

function ActivityBody({ audit, filters }: { audit: AuditView; filters: ReturnType<typeof parseAuditFilters> }) {
  const shown = filterRecords(audit.records, filters);
  const loaded = audit.records.length;
  return (
    <>
      <ChainBanner state={describeChain(audit)} />

      <Card title="Logs" id="logs">
        <ScrollRegion label="Audit logs">
          <table>
            <thead>
              <tr>
                <th scope="col">Log</th>
                <th scope="col">Written by</th>
                <th scope="col">Records</th>
                <th scope="col">Chain</th>
                <th scope="col">File</th>
              </tr>
            </thead>
            <tbody>
              {audit.sources.map((s) => (
                <tr key={s.name}>
                  <td>
                    <code>{s.name}.jsonl</code>
                  </td>
                  <td>{s.name === "rest" ? "the REST API (pnpm server)" : "capforge serve / capforge-mcp"}</td>
                  <td>{s.error ? "—" : s.total}</td>
                  <td>
                    {s.error ? (
                      <Badge tone="bad" title={s.error}>
                        unreadable
                      </Badge>
                    ) : !s.exists ? (
                      <span className="muted">not created yet</span>
                    ) : s.chain.valid ? (
                      <Badge tone="ok">verified</Badge>
                    ) : (
                      <Badge tone="bad">broken at #{s.chain.brokenAt}</Badge>
                    )}
                  </td>
                  <td>
                    <Path value={s.path} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Card>

      <Card
        title="Calls"
        id="calls"
        aside={
          <span className="small muted">
            showing {shown.length} of the latest {loaded}
          </span>
        }
      >
        <form className="filters" method="get" action="/activity" aria-label="Filter calls">
          <div className="field">
            <label htmlFor="q">Search</label>
            <input id="q" name="q" type="search" defaultValue={filters.q} placeholder="operation, caller, error code" />
          </div>
          <Select
            name="outcome"
            label="Outcome"
            value={filters.outcome}
            options={[
              ["ok", "ok"],
              ["failed", "failed"],
              ["denied", "denied by policy"],
            ]}
          />
          <Select
            name="permission"
            label="Permission"
            value={filters.permission}
            options={["read", "execute", "write", "schema", "network", "administrative", "destructive"].map((p) => [
              p,
              p,
            ])}
          />
          <Select
            name="isolation"
            label="Sandbox"
            value={filters.isolation}
            options={[
              ["isolated", "isolated"],
              ["unsandboxed", "not isolated"],
              ["not-run", "not run"],
            ]}
          />
          <Select
            name="source"
            label="Log"
            value={filters.source}
            options={[
              ["rest", "rest"],
              ["mcp", "mcp"],
            ]}
          />
          <div className="field field-actions">
            <button type="submit" className="btn">
              Apply
            </button>
            {hasFilters(filters) ? (
              <Link href="/activity" className="btn btn-quiet">
                Clear
              </Link>
            ) : null}
          </div>
        </form>

        {loaded === 0 ? (
          <EmptyState
            title="No tool calls recorded yet."
            commands={[COMMANDS.forgeJq, COMMANDS.mcpConfig("jq-capabilities")]}
          >
            Calls made by an AI client through <code>capforge serve</code>, or through the REST API, show up here,
            including refusals. <code>capforge demo</code> keeps its own log under <code>demo/</code> in the state
            directory and does not appear here.
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState title="No call matches these filters.">
            <Link href="/activity">Clear the filters</Link> ({plural(loaded, "call")} loaded)
          </EmptyState>
        ) : (
          <AuditTable records={shown} />
        )}
        {audit.total > loaded ? (
          <p className="small muted">
            The logs hold {audit.total} records in total; only the newest {LIMIT} per log are loaded here.
          </p>
        ) : null}
      </Card>
    </>
  );
}
