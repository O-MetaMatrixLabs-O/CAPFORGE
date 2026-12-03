/** Navigation. A module is "live" only when a page exists and it shows real data; the rest are listed as Planned. */
export interface NavItem {
  href: string;
  label: string;
  description: string;
}

export const LIVE_NAV: NavItem[] = [
  { href: "/", label: "Overview", description: "Health, packages and recent activity" },
  { href: "/packages", label: "Packages", description: "Installed capability packages" },
  { href: "/activity", label: "Activity", description: "Every tool call, with its outcome" },
  { href: "/status", label: "Status", description: "What is built and what is not" },
];

/** The modules from the product plan that have no working backend yet. Shown collapsed and never linked. */
export const PLANNED_MODULES: string[] = [
  "Target Discovery",
  "Reverse Engineering Workspace",
  "Harness Generation Workspace",
  "Capability Graph Explorer",
  "MCP Gateway Manager",
  "Security & Permissions Center",
  "Package Management (install, remove)",
  "System Settings",
];

export function isActive(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
