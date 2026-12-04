// The export half of a curve's own rows (lib/curveRows.ts, the one resolver): the figure draws the rows the canvas draws. The
// rows outside a curve's span are NaN in that curve's own column (matplotlib neither draws nor ranges them), so nothing is cut:
// the sheet keeps its rows, and every other series, the exclusion prune and the overlays stay aligned. A curve with no rows of
// its own is windowed by the plot-wide range the same way (never cut), because a cut would take rows from the curves that have
// their own. Refuses, with the reason, whatever it cannot draw as the screen does.

import { curveRowsLayoutRefusal, inSpan, resolveCurveRows } from "./curveRows";
import type { FigureSpec } from "./api/figures";
import { windowFigureInputs } from "./figureRowRange";
import { effectiveChannels } from "./plotdata";
import { activeRowIndices, droppedRows } from "./rowstate";
import type { PlotView } from "./plotview";
import type { ChannelRole, DataStruct, Dataset } from "./types";

type View = Pick<PlotView, "rowRange" | "seriesStyles" | "yKeys" | "xKey" | "seriesOrder" | "errKeys" | "facetKey" | "groupKey" | "polarMode" | "statMode" | "stackMode" | "xFmt">;

/** Does any curve of the view have rows of its own? */
export const ownRowsOn = (styles: PlotView["seriesStyles"] | undefined): boolean => !!styles && Object.values(styles).some((st) => st?.rows);

/** The rows the figure keeps, as a string for a cache key: a wire dataset built from the same data is NOT the same dataset once the
 *  plot window or a curve's own rows changed (the preview's `stableWireDataset` keys on it). Empty when neither is set. */
export const rowsSignature = (view: Pick<PlotView, "rowRange" | "seriesStyles">): string =>
  JSON.stringify([view.rowRange ?? null, Object.entries(view.seriesStyles).flatMap(([ch, st]) => (st?.rows ? [[ch, st.rows]] : []))]);

/** `data` with each plotted curve's column blanked outside the rows the curve draws; the same object when nothing is outside. */
export function maskCurveRows(st: View, data: DataStruct, roles?: Record<number, ChannelRole>): DataStruct {
  const layout = curveRowsLayoutRefusal(st);
  if (layout) throw new Error(`Curve rows: ${layout}; clear the curve's rows in its popup to export it.`);
  const n = data.time.length;
  const plotted = effectiveChannels(data, st.yKeys, st.xKey, roles, st.seriesOrder);
  const others = new Set<number>([...(st.xKey === null ? [] : [st.xKey]), ...Object.values(st.errKeys ?? {})]);
  for (const style of Object.values(st.seriesStyles)) {
    if (style?.colorBy != null) others.add(style.colorBy);
    if (style?.sizeBy != null) others.add(style.sizeBy);
    if (style?.fill && typeof style.fill === "object") others.add(style.fill.vs);
  }
  const masks = new Map<number, (row: number) => boolean>();
  for (const ch of plotted) {
    const style = st.seriesStyles[ch];
    const span = resolveCurveRows(style?.rows, st.rowRange, n);
    if (span.refusal) throw new Error(`Curve rows: ${span.refusal}.`);
    if (span.source === "all") continue;
    if (style?.rows && (others.has(ch) || style.stack || style.hist)) {
      throw new Error(`Curve rows: “${data.labels[ch] ?? `column ${ch + 1}`}” is also an X, error, colour, size, stack or histogram column, so limiting its rows would change other curves too; clear the curve's rows in its popup to export it.`);
    }
    masks.set(ch, (row) => inSpan(span, row));
  }
  if (masks.size === 0) return data;
  return { ...data, values: data.values.map((rowValues, row) => (rowValues.some((_v, ch) => masks.get(ch)?.(row) === false) ? rowValues.map((v, ch) => (masks.get(ch)?.(row) === false ? Number.NaN : v)) : rowValues)) };
}

/** The figure's data and extras holding the rows the canvas draws. Curves with rows of their own: the window is a mask for the others,
 *  never a cut. None: the plot's row window, facet grid and axis break panels included (lib/figureRowRange.ts). */
export function figureRows<E extends Parameters<typeof windowFigureInputs>[2]>(st: PlotView, data: DataStruct, extras: E, roles?: Record<number, ChannelRole>): [DataStruct, E] {
  return ownRowsOn(st.seriesStyles) ? [maskCurveRows(st, data, roles), extras] : (windowFigureInputs(st, data, extras) as [DataStruct, E]);
}

/** `spec` with the rows a plain LINE curve's "every n-th row" skips named in its style (`skip_rows`, `calc.figure_skip_rows`): the export
 *  then draws the line across them to the next kept point, as the canvas does, and a genuinely missing cell still breaks it. Only
 *  where the request's rows are this sheet's kept rows (a flat figure); anywhere else the skipped rows stay NaN (the points show, the
 *  line breaks). `data` is the sheet's (masked) data the spec was built from. */
export function withSkipRows(spec: FigureSpec, st: View, data: DataStruct, live: Dataset | null | undefined, roles?: Record<number, ChannelRole>): FigureSpec {
  if (!Object.values(st.seriesStyles).some((s) => (s?.rows?.every ?? 1) > 1)) return spec;
  const n = data.time.length;
  const kept = live ? activeRowIndices(n, droppedRows(live)) : Array.from({ length: n }, (_v, i) => i);
  if (spec.dataset.time.length !== kept.length) return spec;
  const plotted = effectiveChannels(data, st.yKeys, st.xKey, roles, st.seriesOrder);
  const styles = (spec.series_styles ?? plotted.map(() => null)).slice();
  let any = false;
  plotted.forEach((ch, j) => {
    const style = st.seriesStyles[ch];
    const plain = !(style?.bars || style?.stack || style?.hist || style?.colorBy != null || style?.sizeBy != null || style?.rowStates || style?.markerText || style?.markerTextFrom);
    if (!plain || (style?.rows?.every ?? 1) < 2 || j >= styles.length) return;
    const span = resolveCurveRows(style?.rows, st.rowRange, n);
    const skip = kept.flatMap((row, p) => (row >= span.from && row <= span.to && !span.has(row) ? [p] : []));
    if (skip.length === 0) return;
    styles[j] = { ...(styles[j] ?? {}), skip_rows: skip };
    any = true;
  });
  return any ? { ...spec, series_styles: styles } : spec;
}
