import type { Metadata } from "next";
import Link from "next/link";
import { API_URL, api } from "../../lib/api";
import { COMMANDS } from "../../lib/empty";
import { first, formatDate, plural } from "../../lib/format";
import { filterPackages, sortPackages, summarizePackage } from "../../lib/packages";
import type { RegistryEntry } from "../../lib/types";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Hash,
  PageHeader,
  PermissionBadge,
  ScrollRegion,
} from "../_components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Packages" };

export default async function Packages({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = first((await searchParams).q).slice(0, 100);
  const packages = await api<RegistryEntry[]>("/api/packages");
  const all = packages.ok ? sortPackages(packages.data) : [];
  const shown = filterPackages(all, q);
  const latestKey = new Map<string, string>();
  for (const e of all) if (!latestKey.has(e.name)) latestKey.set(e.name, e.version);

  return (
    <div className="page">
      <PageHeader
        title="Packages"
        subtitle="Capability packages installed on this machine. Each one was validated against the real tool and carries checksums for every file."
        aside={
          // biome-ignore lint/a11y/useSemanticElements: a search landmark on the form itself; <search> is not yet widely supported
          <form className="search" role="search" method="get" action="/packages">
            <label htmlFor="q" className="sr-only">
              Search packages
            </label>
            <input id="q" name="q" type="search" defaultValue={q} placeholder="Search name, tool or operation" />
            <button type="submit" className="btn">
              Search
            </button>
          </form>
        }
      />

      {!packages.ok ? (
        <ErrorState what="The package registry" error={packages.error} apiUrl={API_URL} />
      ) : all.length === 0 ? (
        <Card>
          <EmptyState title="No packages installed yet." commands={[COMMANDS.forgeJq, COMMANDS.forgeSqlite]}>
            Forging discovers the tool, validates every operation against the real binary and installs the package.
            Reload this page afterwards.
          </EmptyState>
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <EmptyState title={`No package matches "${q}".`}>
            <Link href="/packages">Show all {plural(all.length, "package")}</Link>
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <ScrollRegion label="Installed packages">
            <table>
              <thead>
                <tr>
                  <th scope="col">Package</th>
                  <th scope="col">Tool</th>
                  <th scope="col">Operations</th>
                  <th scope="col">Permissions</th>
                  <th scope="col">Validation</th>
                  <th scope="col">Binary pin</th>
                  <th scope="col">Installed</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => {
                  const s = summarizePackage(e);
                  return (
                    <tr key={s.key}>
                      <td>
                        <Link href={`/packages/${s.name}?v=${encodeURIComponent(s.version)}`} className="row-title">
                          {s.name}
                        </Link>
                        <div className="badges small">
                          <span className="muted">v{s.version}</span>
                          {latestKey.get(s.name) === s.version ? <Badge tone="info">latest</Badge> : null}
                        </div>
                      </td>
                      <td>
                        {s.target} <span className="muted">{s.targetVersion}</span>
                        <div className="small muted">{s.license}</div>
                      </td>
                      <td>
                        {s.operationCount}
                        <div className="small muted">
                          {s.verifiedCount} verified · {s.gatedCount} need approval
                        </div>
                      </td>
                      <td>
                        <div className="badges">
                          {s.classes.map((c) => (
                            <PermissionBadge key={c} cls={c} />
                          ))}
                        </div>
                      </td>
                      <td>
                        <Badge tone={s.validationTone}>
                          {s.validation.passed}/{s.validation.total} cases
                        </Badge>
                      </td>
                      <td>
                        <Hash value={s.pin} />
                      </td>
                      <td className="nowrap">{formatDate(s.installedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="small muted">
            {q ? `${plural(shown.length, "match", "matches")} of ${all.length}. ` : ""}
            Serve one to an AI client with <code>capforge mcp-config &lt;package&gt;</code>.
          </p>
        </Card>
      )}
    </div>
  );
}
