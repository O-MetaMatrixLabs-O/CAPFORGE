import type { ChainState } from "../../lib/audit";

const GLYPH = { ok: "✓", bad: "✕", empty: "•" } as const;

export function ChainBanner({ state }: { state: ChainState }) {
  return (
    <div className={`chain chain-${state.level}`} role={state.level === "bad" ? "alert" : "status"}>
      <span className="chain-glyph" aria-hidden="true">
        {GLYPH[state.level]}
      </span>
      <div>
        <strong>{state.title}</strong>
        <div className="small">{state.detail}</div>
      </div>
    </div>
  );
}
