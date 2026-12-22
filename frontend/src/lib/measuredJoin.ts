// The drawing half of lib/measuredCut.ts for a payload built from a SLICE of a sheet's rows (a facet level, an x-break segment, the
// Graph Builder's own view): the rows only FILLED for a SIMS element are left `undefined` in its column, so the line joins the
// element's measured points and no marker or range is taken from a filled row (`bridgeUnmeasured`, as the flat plot does).

import { bridgeUnmeasured } from "./measuredRows";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

/** `payload` (series `j` = `channels[j]`) with the rows that are only filled for a SIMS element left `undefined`. `data` is the
 *  rows the payload was cut from (the analysis view); `rows[i]` is the row of `data` behind payload row `i` (absent: payload row
 *  `i` is row `i` of `data`). The same object when no column has a record of its own depths. */
export function joinFilledRows(payload: PlotPayload, channels: readonly number[], data: DataStruct | null | undefined, rows?: readonly number[]): PlotPayload {
  const out = bridgeUnmeasured(rows ? { ...payload, rowIds: [...rows] } : payload, channels, data);
  return out.data === payload.data ? payload : { ...payload, data: out.data };
}

/** The positions a column leaves `undefined` (`joinFilledRows`): what a figure request names in a curve's `skip_rows`, so the
 *  figure joins the measured points across them (`calc/figure_skip_rows.py`). */
export function joinedPositions(column: ArrayLike<number | null | undefined>): number[] {
  const out: number[] = [];
  for (let j = 0; j < column.length; j++) if (column[j] === undefined) out.push(j);
  return out;
}
