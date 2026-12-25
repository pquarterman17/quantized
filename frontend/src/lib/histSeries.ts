// A histogram SERIES on the XY stage (`SeriesStyle.hist`; F-255..F-264): the series bins its OWN Y column on the
// explicit edges of its spec and draws edge-to-edge bars from zero, overlaid in file order. This is the lazy half
// (it rides the marks chunk, `marksImpl`); the export is `calc/figure_hist.py` on `calc/hist_bins.py`, the ONE
// binning rule, and `tests/fixtures/wire/hist_series.json` pins both. The spec carries what Origin's file has
// to say as explicit parameters (`closed`, `lastBin`, `norm`; see `HistBins`), never a hidden default.
//
// Fail closed: a value outside the first and last edge, a column with no finite value, a bad spec, a histogram
// beside a non-histogram series, or overlaid histograms on different bins draws NOTHING for the series, and the
// status line says why (`histNote`, one sentence, the export's too).
//
// How it reaches uPlot: `withHistograms` replaces the payload's X by the bin EDGES (n + 1 rows) and each
// histogram series' values by its heights (n rows, then a 0 on the last edge so the autoscale reaches zero);
// `histPaths` draws the bar of row i from edge i to edge i + 1. Series after the plotted ones (overlays, grey /
// selected companions) are blanked: they are rows of the OLD X.

import { recordBars } from "./uplotBars";
import type uPlot from "uplot";

import type { PlotPayload } from "./plotdata";
import type { HistBins, SeriesStyle } from "./seriesStyleTypes";
import { sharedAxisTitle } from "./sharedAxisTitle";

/** Same cap as `statplots_binwidth.MAX_WIDTH_BINS`. */
const MAX_BINS = 10_000;
const CLOSED = ["left", "right"];
const LAST_BIN = ["full", "clip", "whole"];
const NORMS = ["count", "probability", "density"];

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** A validated spec, or the reason it is refused (`hist_bins.hist_spec`). */
export function histSpec(raw: unknown): HistBins | string {
  if (!raw || typeof raw !== "object") return "the histogram bins are not an object";
  const r = raw as Record<string, unknown>;
  for (const key of ["begin", "end", "width"]) if (!isNum(r[key])) return `the bin ${key} must be a finite number`;
  const { begin, end, width } = r as { begin: number; end: number; width: number };
  if (width <= 0) return "the bin width must be a positive finite number";
  if (end <= begin) return "the bin end must be above the bin begin";
  if (!CLOSED.includes(r.closed as string)) return "the bin closure must be left or right";
  if (!LAST_BIN.includes(r.lastBin as string)) return "the last-bin rule must be full, clip or whole";
  const norm = r.norm ?? "count";
  if (!NORMS.includes(norm as string)) return "the normalisation must be count, probability or density";
  return { begin, end, width, closed: r.closed as HistBins["closed"], lastBin: r.lastBin as HistBins["lastBin"], norm: norm as HistBins["norm"] };
}

const round9 = (v: number): number => Math.round(v * 1e9) / 1e9;

/** The bin edges `begin + width * k`; the last follows `lastBin` (`hist_bins.hist_edges`). */
export function histEdges(spec: HistBins): number[] | string {
  const ratio = round9((spec.end - spec.begin) / spec.width);
  if (!Number.isFinite(ratio)) return "the bin width is too small for the range";
  const up = Math.ceil(ratio);
  const down = Math.floor(ratio);
  const n = spec.lastBin === "whole" ? down : up;
  if (n < 1) return "the bin width is above the range, so no whole bin fits";
  if (n > MAX_BINS) return `a bin width of ${spec.width} makes ${n} bins; at most ${MAX_BINS}`;
  const edges = Array.from({ length: n + 1 }, (_, k) => spec.begin + spec.width * k);
  // A width that divides the range ends ON `end`: 0 + 0.3 * 3 is 0.8999999999999999, which left a value of exactly 0.9 outside.
  if (up === down || spec.lastBin === "clip") edges[n] = spec.end;
  return edges;
}

/** Number of leading edges for which `before(edge)` holds (edges ascend). */
function lead(edges: readonly number[], before: (e: number) => boolean): number {
  let lo = 0;
  let hi = edges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (before(edges[mid])) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** `{ edges, heights }` of the finite values, heights normalised per `norm`, or the refusal reason. */
export function histCounts(values: readonly (number | null | undefined)[], spec: HistBins): { edges: number[]; heights: number[] } | string {
  const edges = histEdges(spec);
  if (typeof edges === "string") return edges;
  const v = values.filter(ok);
  if (v.length === 0) return "no finite values";
  const lo = edges[0];
  const hi = edges[edges.length - 1];
  const out = v.filter((x) => x < lo || x > hi).length;
  if (out) return `${out} value${out === 1 ? "" : "s"} outside the bins (${lo} to ${hi})`;
  const n = edges.length - 1;
  const counts = new Array<number>(n).fill(0);
  for (const x of v) {
    // closed left: the bin after the last edge <= x; closed right: the bin after the last edge < x
    const k = lead(edges, spec.closed === "left" ? (e) => e <= x : (e) => e < x) - 1;
    counts[Math.min(Math.max(k, 0), n - 1)]++;
  }
  const widths = edges.slice(1).map((e, k) => e - edges[k]);
  const heights = spec.norm === "probability" ? counts.map((c) => c / v.length) : spec.norm === "density" ? counts.map((c, k) => c / (v.length * widths[k])) : counts;
  return { edges, heights };
}

/** The Y title of a bar height, by `norm` (`figure_hist.HIST_Y_TITLES`). */
const HEIGHT_TITLE: Record<string, string> = { count: "Count", probability: "Probability", density: "Density" };

/** The automatic axis titles of a plot whose every plotted curve is a histogram: X names the histogrammed column(s) as the shared
 *  auto title does, Y the bar height ("Count / Density" for a mix). Twin: `figure_hist.hist_axis_titles` (the export). A title the
 *  user typed wins over both where they are used (`uplotOpts`), and an Origin histogram carries its own. Nothing is stored. */
export function histTitles(payload: PlotPayload, own: readonly (HistBins | null)[]): { xLabel: string; xUnit: string; yTitle: string } | null {
  if (!own.length || !own.every(Boolean)) return null;
  const x = sharedAxisTitle(payload.series.slice(0, own.length));
  const heights = [...new Set(own.map((h) => HEIGHT_TITLE[h?.norm ?? "count"] ?? "Count"))];
  return { xLabel: x ?? payload.xLabel, xUnit: x ? "" : payload.xUnit, yTitle: heights.join(" / ") };
}

/** The one sentence for a refused series (twin: `hist_bins.hist_note`). */
export const histNote = (label: string, reason: string): string => `Histogram of ${label}: ${reason}; not drawn`;

const shape = (s: HistBins): string => `${s.begin}|${s.end}|${s.width}|${s.lastBin}`;

/** Per series: null (it can be drawn) or the reason it is refused. `raws[i]` null = not a histogram.
 *  The plot-level rule, twin of `figure_hist.hist_reasons`. */
export function histReasons(values: readonly (readonly (number | null | undefined)[])[], raws: readonly unknown[]): (string | null)[] {
  const specs = raws.map((r) => (r == null ? null : histSpec(r)));
  const good = specs.filter((s): s is HistBins => typeof s === "object" && s !== null);
  const mixed = raws.some((r) => r == null);
  const differ = new Set(good.map(shape)).size > 1;
  return specs.map((s, i) => {
    if (s === null) return null;
    if (typeof s === "string") return s;
    if (mixed) return "a histogram can only share a plot with other histograms";
    if (differ) return "overlaid histograms must share one bin range, width and last-bin rule";
    const got = histCounts(values[i], s);
    return typeof got === "string" ? got : null;
  });
}

let lastNote = "";
/** Tell the status line (once per distinct text), off the render pass. */
function say(note: string): void {
  if (note === lastNote) return;
  lastNote = note;
  if (!note) return;
  // loaded here, not at the top: `marksImpl` loads by itself in every test that builds a plot (uplotRichLabels.storeFree.test.ts)
  import("../store/useApp").then((m) => m.useApp.getState().setStatus(note)).catch(() => {}); // the store is eager in the app: already there
}

/** `payload` with its histogram series binned (module header); the same object when none is a histogram. */
export function withHistograms(payload: PlotPayload, plotted: readonly number[], styles: Record<number, SeriesStyle>): PlotPayload {
  const shown = payload.series.map((_, i) => (i < plotted.length ? styles[plotted[i]]?.hist ?? null : null));
  if (!shown.some(Boolean)) {
    say("");
    return payload;
  }
  const own = shown.slice(0, plotted.length);
  const cols = payload.data.slice(1) as (number | null)[][];
  const why = histReasons(own.map((_, i) => cols[i] ?? []), own);
  const notes = why.flatMap((w, i) => (w ? [histNote(payload.series[i].label, w)] : []));
  say(notes.join("; "));
  const first = own.findIndex((r, i) => r && !why[i]);
  const bins = payload.series.map((_, i) => (first >= 0 && own[i] && !why[i] ? (histCounts(cols[i], histSpec(own[i]) as HistBins) as { edges: number[]; heights: number[] }) : null));
  const edges = first >= 0 ? bins[first]!.edges : null;
  const data = (edges
    ? [edges, ...bins.map((b) => (b ? [...b.heights, 0] : edges.map(() => null)))]
    : [payload.data[0], ...cols.map((c, i) => (own[i] ? c.map(() => null) : c))]) as unknown as uPlot.AlignedData;
  if (!edges) return { ...payload, data };
  const { xCategories: _c, xCategoryBase: _b, xIsDate: _d, blockRows: _r, xStep: _s, yShift: _y, rowIds: _i, ...rest } = payload;
  return { ...rest, ...histTitles(payload, own as (HistBins | null)[]), data, decimated: false };
}

/** The bar of row i runs from edge i to edge i + 1 (X is the edge list), from zero up to the height. A fixed x
 *  range (a layer's own axis, F-266) CLIPS the bars: one past the axis end is cut there, and one wholly past it
 *  is not drawn, as Origin draws the full bins under a hand-set axis. */
export const histPaths: uPlot.Series.PathBuilder = (u, seriesIdx, idx0, idx1) => {
  const xs = u.data[0];
  const ys = u.data[seriesIdx];
  const scale = u.series[seriesIdx].scale ?? "y";
  const floor = u.valToPos(Math.max(0, u.scales[scale]?.min ?? 0), scale, true);
  const path = new Path2D();
  const boxes: number[][] = [];
  const turned = u.scales?.x?.ori === 1;
  const [xmin, xmax] = [u.scales.x?.min, u.scales.x?.max];
  const ends = xmin == null || xmax == null ? [-Infinity, Infinity] : [u.valToPos(xmin, "x", true), u.valToPos(xmax, "x", true)];
  const [lo, hi] = [Math.min(...ends), Math.max(...ends)];
  for (let i = idx0; i <= Math.min(idx1, xs.length - 2); i++) {
    const [x0, x1, y] = [xs[i], xs[i + 1], ys[i]];
    if (x0 == null || x1 == null || !ok(y)) continue;
    const [a, b] = [u.valToPos(x0, "x", true), u.valToPos(x1, "x", true)];
    const [left, right] = [Math.max(lo, Math.min(a, b)), Math.min(hi, Math.max(a, b))];
    if (right <= left) continue;
    const top = u.valToPos(y, scale, true);
    // a turned plot (X and Y exchanged): the bins run down the canvas and the heights across it, as `barPaths` lays bars
    const r = turned ? [Math.min(top, floor), left, Math.abs(floor - top), right - left] : [left, Math.min(top, floor), right - left, Math.abs(floor - top)];
    path.rect(r[0], r[1], r[2], r[3]);
    boxes.push(r);
  }
  recordBars(u, seriesIdx, boxes);
  return { stroke: path, fill: path };
};

/** Histogram styles also say `bars`, so every reader of the style list (legend swatch, series builder) treats
 *  the series as a bar series; `histPaths` then replaces the gap-based bar paths. */
export const histBars = (list: (SeriesStyle | undefined)[]): (SeriesStyle | undefined)[] =>
  list.some((s) => s?.hist) ? list.map((s) => (s?.hist ? { ...s, bars: true } : s)) : list;
