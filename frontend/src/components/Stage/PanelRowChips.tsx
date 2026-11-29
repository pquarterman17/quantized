// The chips of a spatial page's per-panel row windows (ROW_RANGE_CONTRACT 3.6 P4): one per panel that holds a window of its
// own, "panel 2 · rows 21-44 of 200", or "panel 2 · rows 21-9,999 not applied" with the reason when it does not fit its
// sheet (that panel then draws every row). Each is a button: the keyboard route to the panel's curve popup.

import { plotRowWindow } from "../../lib/glyphs";
import { panelWindowText, type PanelWindowInfo } from "../../lib/panelRowRanges";
import type { Dataset } from "../../lib/types";
import { openFigureDialog } from "../../store/figureDialogs";

export default function PanelRowChips({ windows, panelSheet, lifted }: { windows: PanelWindowInfo[]; panelSheet: (index: number) => Dataset | undefined; lifted: boolean }) {
  const own = windows.filter((w) => w.own && w.range);
  if (own.length === 0) return null;
  return (
    <div className="qzk-rowchip qzk-rowchip-alt" style={{ bottom: lifted ? 44 : 8, flexWrap: "wrap", gap: 4 }}>
      {own.map((w) => {
        const { text, refusal } = panelWindowText(w.range!, panelSheet(w.index));
        return (
          <button
            key={w.key}
            type="button"
            className="qzk-glass qzk-result-chip"
            style={{ pointerEvents: "auto", cursor: "default" }}
            title={refusal ?? `Panel ${w.index + 1} draws only these worksheet rows. Click to edit`}
            onClick={() => openFigureDialog({ kind: "panelCurve", key: w.key, index: w.index })}
          >
            <span className="g">{plotRowWindow}</span>
            <span className="v">{`panel ${w.index + 1} · ${text}`}</span>
          </button>
        );
      })}
    </div>
  );
}
