// The plot's row window (ROW_RANGE_CONTRACT 3.3, D4): rows outside
// `PlotView.rowRange` are not drawn and range nothing, yet the payload keeps its
// length, so overlays, error bars and a waterfall stay row-aligned and every row
// keeps its SOURCE index (Select rows, the lasso and Go to Source count source
// rows).
//
// "Not drawn" is the leading-gaps rule (`leadingGapsFixture.test.ts`): a row with
// no x draws no point and ranges neither axis, so a hidden row gets a null x AND
// null values in every column. That reuses the one path that already
// autoscales, strokes and exports "only rows with an x" instead of a second one.
//
// Applied LAST over the composed payload (exclusion mask, fit / baseline / peak
// overlays, selection brush), so a hidden row stays hidden in every companion
// column too: a fit curve outside the window would otherwise stretch the axis.
// The hidden set is two intervals, never a per-row `Set`: a 100-row window on a
// 1M-row sheet allocates nothing per row.

import { inSpan, resolveCurveRows, type CurveRows, type CurveSpan } from "./curveRows";
import { mapColumn } from "./plotColumnOps";
import type { PlotPayload } from "./plotdata";
import type { RowRange } from "./rowRange";

export { windowedDataset } from "./rowWindowDataset"; // loaded with the window by `lib/rowWindowLoader`

/** The dataset row behind payload row `i`: a reduced payload names it
 *  (`rowIds`), a waterfall X-offset one repeats each row per block. */
function sourceRow(payload: PlotPayload, i: number): number {
  return payload.rowIds ? payload.rowIds[i] : payload.blockRows ? i % payload.blockRows : i;
}

/** `payload` with every row outside `range` hidden (null x and values), or the
 *  same object when nothing is outside it or there is no range. A range past the
 *  sheet's `rows` is never clamped: it is not applied and the plot draws every
 *  row (the chip says so, lib/plotRowRangeState.ts). */
export function windowRows(payload: PlotPayload, range: RowRange | null | undefined, rows = Infinity, curves?: string | readonly (CurveRows | undefined)[]): PlotPayload {
  const own = typeof curves === "string" ? (JSON.parse(curves) as (CurveRows | null)[]).map((r) => r ?? undefined) : curves; // the plot passes them by value (a colour edit does not recompose)
  if (own?.some(Boolean)) return windowCurves(payload, range, rows, own);
  if (!range || range.to >= rows) return payload;
  const cols = payload.data as ArrayLike<number | null>[];
  const n = cols[0]?.length ?? 0;
  const plain = !payload.rowIds && !payload.blockRows;
  const hidden = (i: number): boolean => {
    const row = sourceRow(payload, i);
    return row < range.from || row > range.to;
  };
  // A plain payload hides the two intervals [0, from) and (to, n); a reduced or
  // block-laid-out one maps each payload row to its dataset row first.
  const outside = plain ? range.from > 0 || range.to < n - 1 : cols[0] !== undefined && Array.from(cols[0], (_v, i) => hidden(i)).some(Boolean);
  if (!outside) return payload;
  const hide = (col: ArrayLike<number | null>): (number | null)[] => {
    const out = mapColumn(col, (v) => v);
    if (plain) {
      for (let i = 0; i < Math.min(range.from, n); i++) out[i] = null;
      for (let i = Math.max(range.to + 1, 0); i < n; i++) out[i] = null;
    } else {
      for (let i = 0; i < n; i++) if (hidden(i)) out[i] = null;
    }
    return out;
  };
  return { ...payload, data: cols.map(hide) as PlotPayload["data"], rowWindow: true };
}

/** The rows of each drawn series when some curves have rows of their own (`lib/curveRows.ts`, the one resolver): a series
 *  hides the rows outside ITS span (its own rows, else the plot window, else none), and a row no series draws loses its x too,
 *  so it ranges no axis. `curves[s]` is the rows of plotted series `s`; the grey companion and the selection brush of curve `s`
 *  (the `muted` and `selected` series, in order) follow it, and anything else (a fit, baseline or peak overlay) follows the
 *  plot window as before. `rows` is the worksheet's row count. */
function windowCurves(payload: PlotPayload, range: RowRange | null | undefined, rows: number, curves: readonly (CurveRows | undefined)[]): PlotPayload {
  const cols = payload.data as ArrayLike<number | null>[];
  const n = cols[0]?.length ?? 0;
  let muted = 0;
  let picked = 0;
  const spans: CurveSpan[] = payload.series.map((series, s) => {
    const own = s < curves.length ? curves[s] : series.muted ? curves[muted++] : series.selected ? curves[picked++] : undefined;
    return resolveCurveRows(own, range, rows);
  });
  const sources = Array.from({ length: n }, (_v, i) => (payload.rowIds || payload.blockRows ? sourceRow(payload, i) : i));
  // A row a curve leaves out BETWEEN its first and last row (the rows its "every n-th" skips) is `undefined`: the line joins the kept
  // points across it, as the export does (`skip_rows`); outside its first and last row it is `null`. A missing cell of the data
  // itself stays `null` and breaks the line.
  const within = (s: number, i: number): boolean => !spans[s].empty && sources[i] >= spans[s].from && sources[i] <= spans[s].to;
  const drawn = (s: number, i: number): boolean => inSpan(spans[s], sources[i]);
  const x = mapColumn(cols[0], (v, i) => (spans.some((_sp, s) => within(s, i)) ? v : null));
  const ys = cols.slice(1).map((col, s) => mapColumn(col, (v, i) => (drawn(s, i) ? v : within(s, i) ? (undefined as unknown as null) : null)));
  return { ...payload, data: [x, ...ys] as PlotPayload["data"], rowWindow: true };
}
