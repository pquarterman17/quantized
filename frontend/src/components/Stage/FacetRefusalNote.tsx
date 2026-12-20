// The one-line "why this facet grid draws plain markers" note, shared by the focused stage (`MultiPanelStage`) and
// every background window (`windows/BackgroundAltModes`), so a refused grid says so wherever it is drawn. The
// note sits in a strip RESERVED below the grid (the host's bottom inset grows by `NOTE_STRIP`), never over a panel
// title, and clear of the floating tool group at the top (which is why it is not at the top).

import type { CSSProperties } from "react";

import type { FacetPanel } from "../../lib/facet";
import { asksText, facetTextRefusal } from "../../lib/facetTextRefusal";
import type { SeriesStyle } from "../../lib/seriesStyleTypes";

/** Height of the strip reserved under the grid while the note shows, in px. */
export const NOTE_STRIP = 30;

/** The refusal for a facet grid (null when it can draw text, or is no facet grid) and whether a series asks text. */
export function facetGridRefusal(
  grid: readonly FacetPanel[] | null,
  o: { split: boolean; grey: boolean },
  styles: Record<number, SeriesStyle>,
): { refusal: string | null; note: string | null } {
  const refusal = grid ? facetTextRefusal(o) : null;
  const note = refusal !== null && asksText(styles, grid?.flatMap((p) => p.channels) ?? []) ? refusal : null;
  return { refusal, note };
}

/** The host's style with the strip reserved at the bottom when a note shows. */
export function withNoteStrip(style: CSSProperties, note: string | null): CSSProperties {
  return note ? { ...style, bottom: 8 + NOTE_STRIP } : style;
}

/** The title's top edge: 8 px, or below the floating toolbar (`--qz-dock-clear`, published by the stage) so the dock never covers the title. */
export const TITLE_TOP = "max(8px, var(--qz-dock-clear, 0px))";
/** The host's style starting below the floating toolbar (it lay on the top panel's frame), with `band` px reserved for a plot title. */
export const withTitleBand = (style: CSSProperties, band: number): CSSProperties => ({ ...style, top: band ? `calc(${TITLE_TOP} + ${band}px)` : TITLE_TOP });

export default function FacetRefusalNote({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <div className="qzk-rowchip qzk-rowchip-alt" style={{ left: "auto", right: 8, maxWidth: "70%" }}>
      <div className="qzk-glass qzk-result-chip" role="status" title={note} style={{ minWidth: 0 }}>
        <span className="v" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{note}</span>
      </div>
    </div>
  );
}
