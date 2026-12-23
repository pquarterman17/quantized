// Reflectometry workspace: the chips in a plot pane's header. They are the
// plot's key (nothing is drawn over a plot): colour, name and, for the data
// sets of the R(Q) plot, the decade the set is drawn at ("x10^-k").

import { timesTen } from "../../../lib/fitValueFormat";
import { chipColour, type HeaderChip } from "./reflWsPlots";
import "./reflWsPanes.css";

const tone = (c: HeaderChip): string => (c.ink ? "var(--text)" : c.muted ? `color-mix(in oklab, ${chipColour(c.index)} 50%, var(--bg))` : chipColour(c.index));

/** `short`: a stack's share (" · 75.0 %") is left to the tooltip, so a key of four lines fits one row. */
export default function PlotChips({ chips, label, short = false, compact = false }: { chips: readonly HeaderChip[]; label: string; short?: boolean; compact?: boolean }) {
  if (!chips.length) return null;
  return (
    <div className={`qzk-wsp-head${compact ? " qzk-wsp-head-compact" : ""}`} role="group" aria-label={label}>
      {chips.map((c) => (
        <span key={c.key} className="qzk-wsp-chip" title={c.text} data-testid="ws-plot-chip">
          <span className={c.dash ? `qzk-wsp-swatch qzk-wsp-swatch-dash${c.dotted ? " qzk-wsp-swatch-dotted" : ""}` : "qzk-wsp-swatch"} aria-hidden style={c.dash ? { borderColor: tone(c) } : { background: tone(c) }} />
          <span>{short ? c.name.replace(/ · [\d.]+ %/, "").replace(/\bnuclear\b/, "SLD").replace(/\bmagnetic\b/, "mSLD").replace(/ stack /, " ") : c.name}</span>
          {c.marks && !compact && (
            <span className="qzk-wsp-marks" style={{ color: tone(c) }} role="img" aria-label={`cross sections ${c.marks.map((m) => m.spin).join(", ")}`} title={c.marks.map((m) => `${m.glyph} ${m.spin}`).join("  ")}>
              {c.marks.map((m) => `${m.glyph} ${m.spin}`).join("  ")}
            </span>
          )}
          {c.exponent != null && !compact && <span aria-label={`times 10 to the minus ${c.exponent}`}>{timesTen(-c.exponent)}</span>}
        </span>
      ))}
    </div>
  );
}
