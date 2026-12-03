import type { Metadata } from "next";
import { API_URL, api } from "../../lib/api";
import { LIVE_NAV, PLANNED_MODULES } from "../../lib/nav";
import { groupByArea, statusCounts } from "../../lib/status";
import type { StatusDoc } from "../../lib/types";
import { Card, ErrorState, PageHeader, ScrollRegion, StatusPill } from "../_components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Status" };

export default async function Status() {
  const status = await api<StatusDoc>("/api/status");
  return (
    <div className="page">
      <PageHeader
        title="Status"
        subtitle="What is built, what is tested and what is only planned. This is the project's own status matrix, served as it is."
      />

      <Card title="Dashboard modules" id="modules">
        <p className="small muted">
          These pages are built, read-only and show real data. Packages is the registry view and Activity is the
          execution monitor (the audit log):
        </p>
        <ul className="plain-list">
          {LIVE_NAV.map((n) => (
            <li key={n.href}>
              <strong>{n.label}</strong> <span className="muted">· {n.description}</span>
            </li>
          ))}
        </ul>
        <p className="small muted">
          Not built yet (no working backend, so nothing to show): {PLANNED_MODULES.join(", ")}.
        </p>
      </Card>

      {!status.ok ? (
        <ErrorState what="The status matrix" error={status.error} apiUrl={API_URL} />
      ) : (
        <Card
          title="Implementation status"
          id="matrix"
          aside={
            <div className="counts">
              {statusCounts(status.data).map((c) => (
                <span key={c.status}>
                  <StatusPill status={c.status} /> {c.n}
                </span>
              ))}
            </div>
          }
        >
          <p className="small muted">
            Updated {status.data.updated}. Verified means exercised against a real application in CI.
          </p>
          {groupByArea(status.data).map((g) => (
            <section key={g.area} aria-label={g.area}>
              <h3>{g.area}</h3>
              <ScrollRegion label={`${g.area} features`}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Feature</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((i) => (
                      <tr key={i.feature}>
                        <td>{i.feature}</td>
                        <td className="nowrap">
                          <StatusPill status={i.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollRegion>
            </section>
          ))}
        </Card>
      )}
    </div>
  );
}
