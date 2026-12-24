// WHICH ROWS DOES THIS CURVE DRAW AND ANALYSE (plan item 55, audit row C61): the ONE resolver.
//
// A curve's own rows (`SeriesStyle.rows`: from, to, every n-th) are worksheet POSITIONS, 0-based inclusive and shown 1-based,
// the numbering the worksheet's row header uses. They win over the plot-wide window (`PlotView.rowRange`) for that curve; a
// curve with no rows of its own is drawn through the window as before, and a plot nobody touched is drawn exactly as before.
// The span is a statement about the SHEET'S rows only: hidden, excluded, filtered and sorted rows are the sheet's own state, so
// a row inside the span that is excluded or filtered is dropped by the usual analysis view (never added back), and a sort
// leaves the positions where they are (the status line says so, `store/rowRangeShift`). Insert and delete move the span
// (`shiftCurveRows`, hooked into `store/rowRangeShift`).
//
// READERS. Every reader of "the rows of a curve" calls `resolveCurveRows` (the screen, the export, the analyses through
// `analysisCurveRows`) or REFUSES with the reason; none re-derives a range. Found by searching `seriesStyles`, `rowRange`,
// `droppedRows`, `analysisView` and `resolveAnalysisInputs` in `frontend/src`:
//
//   calls the resolver
//   - screen, flat X-Y plot: `lib/plotRowWindow.windowRows` (called from `Stage/usePlotPayload`), per drawn series, its
//     companions (grey excluded rows, the selection brush) following their curve. The autoscale, the legend, the data cursor,
//     "nearest point", Select points and the inset read the drawn payload, so they follow the blanked rows; the x of a row no
//     curve draws is blanked too, so it ranges no axis. Decimation is off while a curve has rows.
//   - export, flat figure: `lib/figureCurveRows.maskCurveRows` (called from `lib/figureSpec`; the overlays follow in
//     `lib/figureSpecOverlays`): the rows outside a curve's span are NaN in that curve's own column, and the rows an "every n-th"
//     skips are named in `skip_rows` (`withSkipRows`, `calc/figure_skip_rows.py`) so the line joins the kept points as the
//     canvas does. Every entry that builds its request from a figure document goes through it: a Library figure, a report
//     figure, a page panel and Send to page, batch export, copy figure, template replay. The older figure builder (no document
//     open: its preview and its Export) masks with the same function (`figurebuilder/legacyFigure`).
//   - analyses: `lib/analysisInputs.resolveAnalysisInputs` (`curveRows` in the request; a test scans every caller) narrows
//     the rows of every tool that reads the analysis view and says "curve rows 21-44" in its input line. Callers: Analysis
//     Center and its input review, Statistics tests, the column picks of the analysis extras, Baseline, Curve measure,
//     Hysteresis, Mag tools; `lib/resultBook` passes null on purpose (a result describes the rows it READ).
//   - fits: `lib/fitselection.resolveFitInputs` (`FitCurveRows`): Curve Fit, its batch and its equation mode READ the rows (an
//     explicit input, so the result records the exact rows, `FitSpec.rowIds`, and replays on them); a replay of a recorded fit
//     ignores the plot (`"none"`).
//   - the ROI gadgets (`lib/quickfit.selectRoiRows`: Quick fit, measurements, cursor interpolation `lib/gadgetMeasure`).
//
//   refuses (with `curveRowsRefusal`, or the resolver's own refusal)
//   - every other fit that goes through `selectedFitData` without declaring that it lays its result on `sourceRows` (the default
//     `"refuse"`: Bumps, Compare models, Model scan, Models, ODR, Robust, Standard curve, the peak tools);
//   - a tool whose response columns draw different rows (one row set per run), and a range past the end;
//   - an export of a limited curve whose column also serves as X, error bar, colour or size source, a stack or histogram
//     series, and any layout that does not read curve rows (facet, group, axis break, stack, statistics, polar): the popup's
//     Rows tab is disabled there and the analyses ignore the stored rows, because the layout draws every row.
//
//   does not carry it
//   - Copy format / Paste format (`lib/graphFormat.portableStyle`, `SERIES_OWNER`) and plot recipes (`lib/plotRecipe`): rows are
//     one sheet's positions, like the plot-wide window.
//
//   a batch over worksheets reads all rows, by design: the peak batch, the integration batch and a global fit's members take every
//   row of each worksheet, and a worksheet other than the plot's has no plot that limits it. For the PLOT'S OWN worksheet they
//   refuse while one of its curves has rows (`curveRowsGate.wholeSheetRowsRefusal`).
//
//   NOT covered, found by searching `analysisData(` and `analysisView(`: the readers that take a whole worksheet or column set,
//   not a plotted curve (pivot, text to columns, transforms, signal processing, FFT, Pawley, ternary, pie, polar map, plots2,
//   field plot, `lib/variability`, `lib/statstage`). They read the analysis view and so every row of the sheet; a limit set on a
//   curve is not a statement they read.
//
// Pure: no store, no React.

import { provideCurveRows } from "./curveRowsGate";
import type { PlotView } from "./plotview";
import type { RowRange } from "./rowRange";
import type { CurveRows } from "./seriesStyleTypes";

export type { CurveRows };

export interface CurveSpan {
  /** First and last row, 0-based inclusive (`to` clamped to the last row), and the step. */
  from: number;
  to: number;
  every: number;
  /** Rows the span holds, before exclusions and filters; 0 when `empty`. */
  count: number;
  source: "curve" | "window" | "all";
  empty: boolean;
  /** "rows 21-44", "every 5th row of rows 21-44", "every row". */
  label: string;
  /** Why the span cannot be used (past the end), or null. A tool refuses with it; the plot draws nothing for the curve. */
  refusal: string | null;
  /** Is worksheet row `row` one of the span's rows? */
  has: (row: number) => boolean;
}

const rowsLabel = (from: number, to: number): string => (from === to ? `row ${from + 1}` : `rows ${from + 1}-${to + 1}`);
const nth = (every: number): string => `${every}${every % 10 === 1 && every % 100 !== 11 ? "st" : every % 10 === 2 && every % 100 !== 12 ? "nd" : every % 10 === 3 && every % 100 !== 13 ? "rd" : "th"}`;

/** The rows a curve draws on a sheet of `n` rows: its own when it has them, else the plot window when it fits the sheet (an
 *  unfit window is not applied, as the plot has always done), else every row. */
export function resolveCurveRows(stored: CurveRows | undefined, window: RowRange | null | undefined, n: number): CurveSpan {
  const own = stored === undefined ? undefined : sanitizeCurveRows(stored); // validated when READ, never repaired
  if (stored !== undefined && !own) return span({ from: 0, to: 0, every: 1, count: 0, source: "curve", empty: true, label: "invalid rows", refusal: "The curve's rows are not a valid row range" });
  if (own) {
    const from = own.from ?? 0;
    const every = own.every ?? 1;
    const wanted = rowsLabel(from, own.to ?? Math.max(n - 1, from));
    if (from >= n) {
      return span({ from, to: from, every, count: 0, source: "curve", empty: true, label: wanted, refusal: `${wanted} are beyond the worksheet's ${n.toLocaleString()} row${n === 1 ? "" : "s"}` });
    }
    const to = Math.min(own.to ?? n - 1, n - 1);
    const label = every > 1 ? `every ${nth(every)} row of ${rowsLabel(from, to)}` : rowsLabel(from, to);
    return span({ from, to, every, count: Math.floor((to - from) / every) + 1, source: "curve", empty: false, label, refusal: null });
  }
  if (window && window.refused === undefined && window.was === undefined && window.to < n && window.from <= window.to) {
    return span({ from: window.from, to: window.to, every: 1, count: window.to - window.from + 1, source: "window", empty: false, label: rowsLabel(window.from, window.to), refusal: null });
  }
  return span({ from: 0, to: Math.max(n - 1, 0), every: 1, count: n, source: "all", empty: n === 0, label: "every row", refusal: null });
}

const span = (s: Omit<CurveSpan, "has">): CurveSpan => ({ ...s, has: (row) => !s.empty && row >= s.from && row <= s.to && (row - s.from) % s.every === 0 });

/** Is worksheet row `row` one of the span's rows? */
export const inSpan = (s: CurveSpan, row: number): boolean => s.has(row);

/** A persisted or typed per-curve rows record, or undefined when it is not one (a non-integer, a negative, `to` below `from`, `every`
 *  below 2 or above 100000, no field at all). Never clamped or repaired: an unreadable record is no rows, and the curve says so. */
export const sanitizeCurveRows = (value: unknown): CurveRows | undefined => {
  const { from, to, every } = (value ?? {}) as CurveRows;
  const int = (v: unknown, min: number): boolean => v === undefined || (Number.isInteger(v) && (v as number) >= min);
  const ok = int(from, 0) && int(to, 0) && int(every, 2) && (every === undefined || every <= 1e5) && (from === undefined || to === undefined || to >= from);
  return ok && (from !== undefined || to !== undefined || every !== undefined) ? { ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}), ...(every !== undefined ? { every } : {}) } : undefined;
};

/** The span's rows, ascending. */
export function spanRows(span: CurveSpan): number[] {
  return span.empty ? [] : Array.from({ length: span.count }, (_v, i) => span.from + i * span.every);
}

/** Do two spans hold the same rows? */
export const sameSpan = (a: CurveSpan, b: CurveSpan): boolean => a.empty === b.empty && a.from === b.from && a.to === b.to && a.every === b.every;

/** The curve rows of the FOCUSED plot as an analysis reads them: the plot's worksheet and each channel's own rows. `null` = no
 *  plot is read (a recorded replay): every row of the analysis view. */
export interface PlotCurveRows { datasetId: string; byChannel: Readonly<Record<number, CurveRows | undefined>>; loading?: true }
export type CurveRowsInput = PlotCurveRows | null;

/** The rows an analysis of `yKeys` on worksheet `datasetId` (`n` rows) takes from the plot's curves: a span, or none (no
 *  curve of these channels has rows of its own), or the reason it refuses (the channels disagree, or the rows are past the end). */
export function analysisCurveRows(input: CurveRowsInput, datasetId: string, yKeys: readonly number[], n: number): { span: CurveSpan | null; refusal: string | null } {
  if (!input || input.datasetId !== datasetId) return { span: null, refusal: null };
  const owns = yKeys.filter((k) => input.byChannel[k]);
  if (owns.length === 0) return { span: null, refusal: null };
  const spans = yKeys.map((k) => resolveCurveRows(input.byChannel[k], null, n));
  const first = spans[0];
  const bad = spans.find((s) => s.refusal);
  if (bad) return { span: null, refusal: bad.refusal };
  if (!spans.every((s) => sameSpan(s, first))) {
    return { span: null, refusal: "The response columns draw different rows in the graph (" + spans.map((s) => s.label).join(" / ") + "): analyse them one at a time, or give them the same rows" };
  }
  return { span: first, refusal: null };
}

/** The curve rows of `styles` (a view's series styles), keyed by channel, for `analysisCurveRows`; null when none has rows. */
export function plotCurveRows(datasetId: string | null, styles: Readonly<Record<number, { rows?: CurveRows } | undefined>>, layoutRefusal: string | null = null): CurveRowsInput {
  if (layoutRefusal) return null; // the layout draws every row: so does the analysis
  const byChannel: Record<number, CurveRows> = {};
  for (const [k, s] of Object.entries(styles)) if (s?.rows) byChannel[Number(k)] = s.rows;
  return datasetId && Object.keys(byChannel).length ? { datasetId, byChannel } : null;
}

/** Why the plot's layout cannot apply a curve's own rows, or null for the flat X-Y plot that does. The facet grid, an encoded or
 *  grouped plot, an axis break, a stack, a statistics or polar plot do not read them, so the curve's popup disables the control
 *  there, and the export and the analyses ignore the stored rows while the layout draws all of them (never a fit on rows the plot
 *  does not show). */
export function curveRowsLayoutRefusal(view: Pick<PlotView, "facetKey" | "groupKey" | "polarMode" | "statMode" | "stackMode" | "xFmt">): string | null {
  if (view.statMode || view.polarMode) return "statistics and polar plots draw their own rows";
  if (view.facetKey != null || view.groupKey != null) return "a faceted, grouped or encoded plot draws every row of its panels";
  if (view.stackMode || view.xFmt.breaks?.length) return "a stacked plot or an axis break draws every row";
  return null;
}

/** A tool that cannot read curve rows refuses with this when a channel it reads has some. */
export const curveRowsRefusal = (what: string): string => `${what} cannot read a curve's own rows: clear them in the curve's popup, or use a tool that does`;

const OPEN_END = 1e9;

/** The record after rows are inserted: `from` and `to` move as a plot window does (`shiftRangeForInsert`: inserted inside, the range
 *  grows; appended after it, it does not). An open end stays open. */
export function shiftCurveRows(rows: CurveRows, shift: (range: RowRange) => RowRange & { was?: string }): CurveRows | undefined {
  if (rows.from === undefined && rows.to === undefined) return rows; // only `every`: no position to move
  const moved = shift({ from: rows.from ?? 0, to: rows.to ?? OPEN_END }); // an open end is a sentinel past any row, and stays open
  if (moved.was !== undefined) return undefined; // every row of it was deleted: the curve draws every row again, and the status line says so
  return { ...(rows.from !== undefined ? { from: moved.from } : {}), ...(rows.to !== undefined ? { to: moved.to } : {}), ...(rows.every !== undefined ? { every: rows.every } : {}) };
}

provideCurveRows({ analysisCurveRows, inSpan, plotCurveRows, curveRowsLayoutRefusal, curveRowsRefusal, resolveCurveRows }); // the eager door (lib/curveRowsGate.ts) finds the resolver here
