// The Stat histogram's draw and export wire under the opt-in options (`lib/statHistOpts`): a `histogram_options`
// response (`calc/statplots_hist_opts.py`: edges, heights, cumulative lines, a scaled fit curve, the left-out and fit
// notes) becomes the same `histogram` draw the named-rule path makes, with the options stamped on for the export.

import { resolvedPalette } from "../../lib/plotEncodingWire";
import { heightTitle, histWire, type HistOpts } from "../../lib/statHistOpts";
import type { StatplotFigureSpec } from "../../lib/api/figures";
import type { StatDrawData } from "./statRender";

type Hist = Extract<StatDrawData, { mode: "histogram" }>;
interface OptSeries { counts: number[]; cumulative?: number[] }
interface OptResult {
  edges: number[];
  series: OptSeries[];
  height: string;
  note?: string | null;
  fit?: { dist: string; x: number[]; pdf: number[]; note?: string };
}
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number) : []);

/** The draw of an options response for these series `labels` (one: a plain histogram of its column, several: overlaid
 *  or split series on shared edges). */
export function optionsDraw(r: unknown, labels: readonly string[], valueLabel: string, opts: HistOpts): Hist {
  const o = r as OptResult;
  const series = o.series.map((s, i) => ({ label: labels[i] ?? `column ${i + 1}`, counts: nums(s.counts) }));
  const notes = [o.note, o.fit?.note].filter((n): n is string => !!n).join("; ");
  const cum = opts.cumulative && o.series.every((s) => s.cumulative);
  return {
    mode: "histogram",
    edges: nums(o.edges),
    counts: series[0].counts,
    ...(series.length > 1 ? { series } : {}),
    density: o.height === "density",
    ...(o.fit ? { fit: { dist: o.fit.dist, x: nums(o.fit.x), pdf: nums(o.fit.pdf) } } : {}),
    valueLabel,
    histOpts: opts,
    ...(heightTitle(opts) ? { yCaption: heightTitle(opts) } : {}),
    ...(notes ? { note: notes } : {}),
    ...(cum ? { cumulative: { lines: o.series.map((s) => nums(s.cumulative)), names: series.map((s) => s.label) } } : {}),
  };
}

/** The histogram options of a settled draw on the export request: fixed bins, height, the cumulative line (never with a
 *  stack: the server refuses it), the Y title, and the column's name for the legend of a lone histogram. Nothing for a
 *  draw made with no option. */
export function histOptsWire(d: Hist): Partial<StatplotFigureSpec> {
  const o = d.histOpts;
  if (!o) return {};
  const w = histWire(o);
  const cumulative = !!w.cumulative && !d.stack && !d.side;
  return {
    dist3: {
      type: "stack", stack: !!d.stack, ...(d.side && !d.stack ? { side: true } : {}), ...(d.stack && d.percent ? { percent: true } : {}),
      ...(d.yBreaks ? { breaks: d.yBreaks } : {}),
      ...(w.fixed ? { fixed: w.fixed } : {}), ...(w.height ? { height: w.height } : {}),
      ...(cumulative ? { cumulative: true, cum_color: resolvedPalette()?.[1] } : {}),
    },
    ...(heightTitle(o) && !(d.stack && d.percent) ? { y_label: heightTitle(o) } : {}),
    ...(!d.series ? { labels: [d.valueLabel] } : {}),
  };
}
