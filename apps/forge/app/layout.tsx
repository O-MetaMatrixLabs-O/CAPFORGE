import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "CAPFORGE — Capabilities Forge",
  description: "Software capability discovery, harness generation and native MCP integration.",
};

const MODULES: { name: string; status: "Live" | "Planned" }[] = [
  { name: "Forge Overview", status: "Live" },
  { name: "Target Discovery", status: "Planned" },
  { name: "Reverse Engineering Workspace", status: "Planned" },
  { name: "Harness Generation Workspace", status: "Planned" },
  { name: "Capability Graph Explorer", status: "Planned" },
  { name: "MCP Gateway Manager", status: "Planned" },
  { name: "Capability Registry", status: "Planned" },
  { name: "Execution Monitor", status: "Planned" },
  { name: "Security & Permissions Center", status: "Planned" },
  { name: "Package Management", status: "Planned" },
  { name: "System Settings", status: "Planned" },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <aside className="sidebar" aria-label="Modules">
            <div className="brand">
              <span className="brand-mark" aria-hidden>
                ◆
              </span>
              <div>
                <div className="brand-name">CAPFORGE</div>
                <div className="brand-sub">Capabilities Forge</div>
              </div>
            </div>
            <nav>
              {MODULES.map((m) => (
                <div
                  key={m.name}
                  className={`nav-item ${m.status === "Live" ? "live" : "planned"}`}
                  aria-disabled={m.status !== "Live"}
                >
                  <span>{m.name}</span>
                  <span className={`badge ${m.status === "Live" ? "badge-live" : "badge-planned"}`}>{m.status}</span>
                </div>
              ))}
            </nav>
            <p className="sidebar-note">Planned modules are not navigable until they have a working backend.</p>
          </aside>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
