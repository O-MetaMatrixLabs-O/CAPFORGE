"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive, LIVE_NAV } from "../../lib/nav";

export function NavLinks() {
  const pathname = usePathname();
  return (
    <ul className="nav-list">
      {LIVE_NAV.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              className={`nav-link${active ? " active" : ""}`}
              {...(active ? { "aria-current": "page" as const } : {})}
            >
              <span>{item.label}</span>
              <span className="nav-desc">{item.description}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
