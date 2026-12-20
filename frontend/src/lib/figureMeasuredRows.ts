// The export half of lib/measuredRows.ts: a curve whose sheet merged several depth grids (a SIMS element with its own depths)
// is drawn through its own measured points. The rows that exist only because another element was measured there are named in
// the curve's `skip_rows` (calc/figure_skip_rows.py), so the figure joins the measured points and puts a marker on none of the
// others, as the canvas does. Only where the request's rows are this sheet's kept rows (a flat figure); anywhere else the figure
// is drawn as before.

import type { FigureSpec } from "./api/figures";
import { figureRows, withSkipRows } from "./figureCurveRows";
import { measuredRows } from "./measuredRows";
import { effectiveChannels } from "./plotdata";
import type { PlotView } from "./plotview";
import { activeRowIndices, droppedRows } from "./rowstate";
import type { ChannelRole, DataStruct, Dataset } from "./types";

type View = Pick<PlotView, "seriesStyles" | "yKeys" | "xKey" | "seriesOrder">;

export function withMeasuredRows(spec: FigureSpec, st: View, data: DataStruct, live: Dataset | null | undefined, roles?: Record<number, ChannelRole>): FigureSpec {
  const masks = measuredRows(data);
  if (!masks || spec.group_col !== undefined || spec.encoding || spec.facets?.length) return spec;
  const n = data.time.length;
  const kept = live ? activeRowIndices(n, droppedRows(live)) : Array.from({ length: n }, (_v, i) => i);
  if (spec.dataset.time.length !== kept.length) return spec;
  const plotted = effectiveChannels(data, st.yKeys, st.xKey, roles, st.seriesOrder);
  if (spec.y_keys && spec.y_keys.length !== plotted.length) return spec;
  const styles = (spec.series_styles ?? plotted.map(() => null)).slice();
  let any = false;
  plotted.forEach((ch, j) => {
    const mask = masks.get(ch);
    const style = st.seriesStyles[ch];
    const plain = !(style?.bars || style?.stack || style?.hist || style?.colorBy != null || style?.sizeBy != null || style?.rowStates || style?.markerText || style?.markerTextFrom);
    if (!mask || !plain || j >= styles.length) return;
    const skip = kept.flatMap((row, p) => (mask[row] ? [] : [p]));
    if (skip.length === 0) return;
    const prior = (styles[j] as { skip_rows?: number[] } | null)?.skip_rows ?? [];
    styles[j] = { ...(styles[j] ?? {}), skip_rows: [...new Set([...prior, ...skip])].sort((a, b) => a - b) };
    any = true;
  });
  return any ? { ...spec, series_styles: styles } : spec;
}

/** The rows a curve leaves out of its line, both kinds: its "every n-th row" and the rows another curve was measured at. */
export const withJoinedRows = (spec: FigureSpec, st: View & Parameters<typeof withSkipRows>[1], data: DataStruct, live: Dataset | null | undefined, roles?: Record<number, ChannelRole>): FigureSpec =>
  withMeasuredRows(withSkipRows(spec, st, data, live, roles), st, data, live, roles);
export { figureRows }; // the one door the figure spec reads its row handling from
