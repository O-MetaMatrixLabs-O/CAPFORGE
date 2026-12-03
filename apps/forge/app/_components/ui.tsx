import type { ReactNode } from "react";
import { shortHash } from "../../lib/format";
import { permissionInfo, type Tone } from "../../lib/permissions";
import { pillClass } from "../../lib/status";

const GLYPH: Record<Tone, string> = { ok: "✓", info: "•", warn: "!", bad: "✕", neutral: "•" };

/** Tone is never conveyed by colour alone: every badge has a glyph and a text label. */
export function Badge({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge badge-${tone}`} {...(title ? { title } : {})}>
      <span aria-hidden="true" className="badge-glyph">
        {GLYPH[tone]}
      </span>
      {children}
    </span>
  );
}

export function PermissionBadge({ cls }: { cls: string }) {
  const info = permissionInfo(cls);
  return (
    <Badge tone={info.tone} title={info.summary}>
      {info.label}
    </Badge>
  );
}

export function StatusPill({ status }: { status: string }) {
  return <span className={pillClass(status)}>{status}</span>;
}

export function PageHeader({ title, subtitle, aside }: { title: string; subtitle?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="muted lead">{subtitle}</p> : null}
      </div>
      {aside ? <div className="page-aside">{aside}</div> : null}
    </header>
  );
}

export function Card({
  title,
  aside,
  children,
  id,
}: {
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className="card" {...(id ? { id, "aria-labelledby": headingId } : {})}>
      {title ? (
        <div className="card-head">
          <h2 id={headingId}>{title}</h2>
          {aside ? <div className="card-aside">{aside}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className={`stat${tone ? ` stat-${tone}` : ""}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

/** A command the user can copy. Plain text: no script needed. */
export function Command({ children }: { children: string }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a command wider than the card scrolls, so keyboard users must be able to focus it
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label names the command for screen readers
    <pre className="command" tabIndex={0} aria-label={`Command: ${children}`}>
      <span aria-hidden="true" className="prompt">
        $
      </span>
      <code>{children}</code>
    </pre>
  );
}

export function EmptyState({
  title,
  children,
  commands = [],
}: {
  title: string;
  children?: ReactNode;
  commands?: string[];
}) {
  return (
    <div className="state state-empty">
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
      {commands.map((c) => (
        <Command key={c}>{c}</Command>
      ))}
    </div>
  );
}

export function ErrorState({ what, error, apiUrl }: { what: string; error: string; apiUrl: string }) {
  return (
    <div className="state state-error" role="alert">
      <strong>{what} unavailable</strong>
      <p>
        The CAPFORGE API at <code>{apiUrl}</code> did not answer ({error}). Nothing is shown here rather than something
        made up.
      </p>
      <Command>pnpm server</Command>
    </div>
  );
}

export function Hash({ value, length = 12 }: { value: string | undefined; length?: number }) {
  if (!value) return <span className="muted">—</span>;
  return (
    <code className="hash" title={value}>
      {shortHash(value, length)}
    </code>
  );
}

/** A path, shown whole and allowed to wrap at any character (long Windows and POSIX paths alike). */
export function Path({ value }: { value: string | undefined }) {
  if (!value) return <span className="muted">—</span>;
  return <code className="path">{value}</code>;
}

/** A horizontally scrollable region. It takes focus so keyboard users can scroll it. */
export function ScrollRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard
    // biome-ignore lint/a11y/useSemanticElements: a div is right here; <section> would add a landmark per table
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}
