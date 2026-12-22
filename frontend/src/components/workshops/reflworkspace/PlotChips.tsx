// Reflectometry workspace: the chips in a plot pane's header. They are the
// plot's key (nothing is drawn over a plot): colour, name and, for the data
// sets of the R(Q) plot, the decade the set is drawn at ("x10^-k").

import { chipColour, type HeaderChip } from "./reflWsPlots";
import "./reflWsPanes.css";

export default function PlotChips({ chips, label }: { chips: readonly HeaderChip[]; label: string }) {
  if (!chips.length) return null;
  return (
    <div className="qzk-wsp-head" role="group" aria-label={label}>
      {chips.map((c) => (
        <span key={c.key} className="qzk-wsp-chip" title={c.text} data-testid="ws-plot-chip">
          <span className={c.dash ? "qzk-wsp-swatch qzk-wsp-swatch-dash" : "qzk-wsp-swatch"} aria-hidden style={c.dash ? { borderColor: chipColour(c.index) } : { background: chipColour(c.index) }} />
          <span>{c.name}</span>
          {c.exponent != null && (
            <span aria-label={`times 10 to the minus ${c.exponent}`}>
              ×10<sup>−{c.exponent}</sup>
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
