import Link from "next/link";
import { isolationOf, outcomeDetail, outcomeOf } from "../../lib/audit";
import { formatDuration, formatTime } from "../../lib/format";
import type { AuditRecordView } from "../../lib/types";
import { Badge, Hash, PermissionBadge, ScrollRegion } from "./ui";

export function OutcomeBadge({ r }: { r: AuditRecordView }) {
  const o = outcomeOf(r);
  const detail = outcomeDetail(r);
  if (o === "ok") return <Badge tone="ok">ok</Badge>;
  if (o === "denied")
    return (
      <Badge tone="warn" title={detail}>
        denied
      </Badge>
    );
  return (
    <Badge tone="bad" title={detail}>
      failed
    </Badge>
  );
}

export function IsolationBadge({ r }: { r: AuditRecordView }) {
  const state = isolationOf(r);
  if (state === "not-run") return <span className="muted">not run</span>;
  if (state === "isolated")
    return (
      <Badge tone="ok" title={`provider ${r.sandbox?.provider}; network ${r.sandbox?.network ? "allowed" : "blocked"}`}>
        isolated · {r.sandbox?.provider}
      </Badge>
    );
  return (
    <Badge tone="warn" title="The sandbox was switched off for this call: the tool ran with the user's permissions.">
      not isolated
    </Badge>
  );
}

export function AuditTable({ records, compact = false }: { records: AuditRecordView[]; compact?: boolean }) {
  return (
    <ScrollRegion label="Audit records">
      <table>
        <thead>
          <tr>
            <th scope="col">Time</th>
            {compact ? null : <th scope="col">Log</th>}
            <th scope="col">Operation</th>
            <th scope="col">Permission</th>
            {compact ? null : <th scope="col">Caller</th>}
            <th scope="col">Outcome</th>
            <th scope="col">Sandbox</th>
            {compact ? null : <th scope="col">Time taken</th>}
          </tr>
        </thead>
        <tbody>
          {records.map((r) => {
            const detail = outcomeDetail(r);
            return (
              <tr key={`${r.source}-${r.id}`}>
                <td className="nowrap mono">{formatTime(r.timestamp)}</td>
                {compact ? null : <td>{r.source}</td>}
                <td>
                  <Link href={`/packages?q=${encodeURIComponent(r.operationId)}`} className="plain" prefetch={false}>
                    <code>{r.operationId}</code>
                  </Link>
                </td>
                <td>
                  <div className="badges">
                    {r.permissions.map((p) => (
                      <PermissionBadge key={p} cls={p} />
                    ))}
                  </div>
                </td>
                {compact ? null : <td>{r.principal}</td>}
                <td>
                  <OutcomeBadge r={r} />
                  {detail ? <div className="small muted detail">{detail}</div> : null}
                </td>
                <td>
                  <IsolationBadge r={r} />
                </td>
                {compact ? null : (
                  <td className="nowrap">
                    {formatDuration(r.outcome?.durationMs)}
                    {r.target.executableSha256 ? (
                      <div className="small muted">
                        pin <Hash value={r.target.executableSha256} length={8} />
                      </div>
                    ) : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
