import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PLANNED_MODULES } from "../lib/nav";
import { NavLinks } from "./_components/nav-links";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CAPFORGE", template: "%s · CAPFORGE" },
  description: "Software capability discovery, harness generation and native MCP integration.",
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: "#0a0e17", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                ◆
              </span>
              <div>
                <div className="brand-name">CAPFORGE</div>
                <div className="brand-sub">Capabilities Forge</div>
              </div>
            </div>
            <nav aria-label="Main">
              <NavLinks />
            </nav>
            <details className="planned">
              <summary>Planned modules ({PLANNED_MODULES.length})</summary>
              <ul>
                {PLANNED_MODULES.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              <p className="small">Not built yet, so not clickable. See Status.</p>
            </details>
            <p className="sidebar-note small">
              Read-only view of this machine. It cannot run tools or approve anything; use the <code>capforge</code>{" "}
              command for that.
            </p>
          </aside>
          <main id="main" className="main" tabIndex={-1}>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
