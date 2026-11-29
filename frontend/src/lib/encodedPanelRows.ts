// An ENCODED facet panel's points as sheet rows (a grid split by a group or an encoding, `plotEncoding.encodedFacetPanels`).
// Its slices are cut from the dataset the panels were built over, so panel point j is the dataset row `rowIds[j]` (and
// the sheet row `offset + rowIds[j]`: `offset` is the plot's row window start). Like a stack panel's rows
// (lib/stackBoxRows.ts) that is VERIFIED, point by point, and never guessed by position: the X of every point must be
// its row's X, and a series' value at a point either empty (the row is in another level's cell) or its channel's value
// at that row. Anything else, including a panel that carries greyed companions or a series whose channel it does not
// name, is refused. Pure; loaded on demand from lib/panelBoxRows.ts.

import type { FacetPanel } from "./facet";
import type { Dataset } from "./types";

const same = (a: number | null | undefined, b: number | null | undefined): boolean =>
  a === b || (!Number.isFinite(a ?? NaN) && !Number.isFinite(b ?? NaN));

/** `panel`'s points as sheet rows, or null when it cannot be traced. `view` is the dataset the panels were built over. */
export function encodedPanelSheetRows(
  panel: Pick<FacetPanel, "rowIds" | "payload" | "channels">,
  view: Dataset,
  xKey: number | null,
  offset: number,
): number[] | null {
  const ids = panel.rowIds;
  const { data, series } = panel.payload;
  const xs = data[0] as ArrayLike<number | null | undefined>;
  // A greyed panel adds companion series after the encoded ones: its points are not all selectable ones.
  if (!ids || ids.length !== xs.length || series.length !== panel.channels.length || data.length !== series.length + 1) return null;
  const { time, values } = view.data;
  const out: number[] = [];
  for (let j = 0; j < ids.length; j++) {
    const r = ids[j];
    if (!Number.isInteger(r) || r < 0 || r >= time.length) return null;
    if (!same(xs[j], xKey === null ? time[r] : values[r]?.[xKey])) return null;
    for (let i = 0; i < series.length; i++) {
      const v = (data[i + 1] as ArrayLike<number | null | undefined>)[j];
      if (v == null) continue; // outside this series' level, or a break
      if (!same(v, values[r]?.[panel.channels[i]])) return null;
    }
    out.push(offset + r);
  }
  return out;
}
