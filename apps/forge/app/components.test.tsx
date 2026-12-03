import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AuditRecordView } from "../lib/types";
import { AuditTable } from "./_components/audit-table";
import { ChainBanner } from "./_components/chain-banner";
import { Badge, Command, EmptyState, ErrorState, Hash, PermissionBadge, StatusPill } from "./_components/ui";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

const rec = (over: Partial<AuditRecordView>): AuditRecordView => ({
  id: "a1",
  seq: 0,
  timestamp: "2026-12-03T08:43:54.000Z",
  principal: "mcp:stdio",
  channel: "mcp",
  source: "mcp",
  operationId: "jq.eval",
  permissions: ["read"],
  decision: "allowed",
  approved: false,
  target: { name: "jq", executableSha256: "ab".repeat(32) },
  sandbox: { provider: "bwrap", isolated: true, network: false, seccomp: true },
  outcome: { ok: true, durationMs: 4 },
  ...over,
});

describe("badges", () => {
  it("never relies on colour alone: glyph is decorative, label is text", () => {
    const out = html(<PermissionBadge cls="destructive" />);
    expect(out).toContain("badge-bad");
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain(">destructive<");
  });
  it("renders unknown classes as neutral text", () => {
    expect(html(<PermissionBadge cls="mystery" />)).toContain("badge-neutral");
  });
  it("renders status pills and hashes", () => {
    expect(html(<StatusPill status="In development" />)).toContain("pill-in-development");
    expect(html(<Hash value={"f".repeat(64)} length={8} />)).toContain("ffffffff…");
    expect(html(<Hash value={undefined} />)).toContain("—");
    expect(html(<Badge tone="ok">fine</Badge>)).toContain("badge-ok");
  });
});

describe("states", () => {
  it("empty states show the exact command to run", () => {
    const out = html(
      <EmptyState title="No packages yet." commands={["capforge forge jq"]}>
        Forge one.
      </EmptyState>,
    );
    expect(out).toContain("No packages yet.");
    expect(out).toContain("capforge forge jq");
    expect(out).toContain('class="command"');
  });
  it("error states are alerts, name the API address and show no data", () => {
    const out = html(<ErrorState what="Packages" error="fetch failed" apiUrl="http://127.0.0.1:4317" />);
    expect(out).toContain('role="alert"');
    expect(out).toContain("http://127.0.0.1:4317");
    expect(out).toContain("fetch failed");
    expect(out).toContain("pnpm server");
  });
  it("commands are plain text with an accessible name", () => {
    const out = html(<Command>capforge doctor</Command>);
    expect(out).toContain('aria-label="Command: capforge doctor"');
  });
});

describe("chain banner", () => {
  it("announces a broken chain as an alert", () => {
    const out = html(<ChainBanner state={{ level: "bad", title: "Hash chain broken", detail: "rest.jsonl fails" }} />);
    expect(out).toContain('role="alert"');
    expect(out).toContain("chain-bad");
    expect(out).toContain("Hash chain broken");
  });
  it("is a polite status when fine", () => {
    expect(html(<ChainBanner state={{ level: "ok", title: "Hash chain verified", detail: "" }} />)).toContain(
      'role="status"',
    );
  });
});

describe("audit table", () => {
  it("shows outcome, permission, sandbox provider and reasons for denials", () => {
    const out = html(
      <AuditTable
        records={[
          rec({}),
          rec({
            id: "a2",
            operationId: "sqlite3.query",
            permissions: ["destructive"],
            decision: "denied",
            reason: "statement class destructive is not allowed",
            outcome: undefined,
            sandbox: undefined,
          }),
          rec({
            id: "a3",
            outcome: { ok: false, errorCode: "TIMEOUT", durationMs: 5000 },
            sandbox: { provider: "none", isolated: false, network: true, seccomp: false },
          }),
        ]}
      />,
    );
    expect(out).toContain("2026-12-03 08:43:54 UTC");
    expect(out).toContain("isolated · bwrap");
    expect(out).toContain(">denied<");
    expect(out).toContain("statement class destructive is not allowed");
    expect(out).toContain("not run");
    expect(out).toContain("not isolated");
    expect(out).toContain("TIMEOUT");
    expect(out).toContain('aria-label="Audit records"');
  });
  it("escapes untrusted record text", () => {
    const out = html(<AuditTable records={[rec({ operationId: "<img src=x onerror=alert(1)>" })]} />);
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
  });
  it("compact mode drops the secondary columns", () => {
    const out = html(<AuditTable records={[rec({})]} compact />);
    expect(out).not.toContain("Caller");
    expect(out).not.toContain("Time taken");
  });
});
