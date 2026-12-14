// The Stat histogram's opt-in options (item 53: S42, S44, S45, S46), saved SPARSE on `StatPicks.dist2Extra`
// (`histFixed`, `histHeight`, `histCum`; absent = today's histogram, byte for byte). The edges, heights, cumulative
// line and fitted curve are all made by the server (`calc/statplots_hist_opts.py`, one module for the screen and the
// export); this file only validates what is typed and saved, words the refusals, and builds the request fields.
// The eager sanitizer keeps `dist2Extra` as a plain object; EVERY value is re-validated here, where it is read.

export type HistHeight = "count" | "percent" | "probability" | "density";
export const HIST_HEIGHTS: readonly HistHeight[] = ["count", "percent", "probability", "density"];
/** The Y axis title each height gives ("Count", "Percent", ...), as `CAPTIONS` on the server. */
export const HEIGHT_TITLES: Record<HistHeight, string> = { count: "Count", percent: "Percent", probability: "Probability", density: "Density" };
/** The curves a histogram or a CDF is fitted with: the four location-scale ones, then the positive families fitted with the location at 0
 *  (`calc/statplots_fitdist.py`). The saved `fit` whitelist (`plotviewSanitize.STAT_PICK_VALUES`) lists the same names. */
export const FIT_CURVES = ["norm", "logistic", "laplace", "uniform", "lognorm", "expon", "weibull_min", "gamma"] as const;

/** Fixed bins: a width OR a number of bins, an optional begin and end (absent: the data's own), the closed side. */
export interface HistFixed {
  width?: number;
  count?: number;
  begin?: number;
  end?: number;
  /** "right": bins are (a, b]; absent: [a, b), numpy's. */
  closed?: "right";
}
/** What the draw, the facets and the export carry (the saved `dist2Extra` keys, read together). */
export interface HistOpts {
  fixed?: HistFixed;
  height?: HistHeight;
  cumulative?: boolean;
}

import { countRefusal, widthRefusal } from "./statOptionRules";

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A saved fixed-bins spec, kept whole or dropped (a spec with no size, both sizes, or end <= begin is no spec). */
export function cleanHistFixed(v: unknown): HistFixed | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const width = fin(o.width) && widthRefusal(o.width, fin(o.begin) ? o.begin : undefined, fin(o.end) ? o.end : undefined) === null ? o.width : undefined;
  const count = fin(o.count) && countRefusal(o.count) === null ? o.count : undefined;
  if ((width === undefined) === (count === undefined)) return undefined;
  const begin = fin(o.begin) ? o.begin : undefined;
  const end = fin(o.end) ? o.end : undefined;
  if (begin !== undefined && end !== undefined && end <= begin) return undefined;
  return {
    ...(width !== undefined ? { width } : { count }),
    ...(begin !== undefined ? { begin } : {}), ...(end !== undefined ? { end } : {}),
    ...(o.closed === "right" ? { closed: "right" as const } : {}),
  };
}

/** The three saved keys, each kept only when well formed. */
export function cleanHistOpts(o: Record<string, unknown>): { histFixed?: HistFixed; histHeight?: HistHeight; histCum?: true } {
  const fixed = cleanHistFixed(o.histFixed);
  return {
    ...(fixed ? { histFixed: fixed } : {}),
    ...(HIST_HEIGHTS.includes(o.histHeight as HistHeight) ? { histHeight: o.histHeight as HistHeight } : {}),
    ...(o.histCum === true ? { histCum: true as const } : {}),
  };
}

type Saved = { histFixed?: HistFixed; histHeight?: HistHeight; histCum?: true };
/** The options of a saved `dist2Extra` (undefined when it holds none). */
export const histOptsOf = (e: Saved | undefined): HistOpts | undefined =>
  e && (e.histFixed || e.histHeight || e.histCum)
    ? { ...(e.histFixed ? { fixed: e.histFixed } : {}), ...(e.histHeight ? { height: e.histHeight } : {}), ...(e.histCum ? { cumulative: true } : {}) }
    : undefined;

/** The request fields (`fixed`, `height`, `cumulative`), only those set: none at all is today's request. */
export function histWire(o: HistOpts | undefined): { fixed?: { width?: number; count?: number; begin?: number; end?: number; closed: "left" | "right" }; height?: HistHeight; cumulative?: true } {
  if (!o) return {};
  const f = o.fixed;
  return {
    ...(f ? { fixed: { ...f, closed: f.closed ?? "left" } } : {}),
    ...(o.height ? { height: o.height } : {}),
    ...(o.cumulative ? { cumulative: true as const } : {}),
  };
}

/** A fixed-bins spec with the blank begin and end filled from `values` (every panel of a facet grid shares one range). */
export function pooledFixed(f: HistFixed | undefined, values: readonly (readonly number[])[]): HistFixed | undefined {
  if (!f || (f.begin !== undefined && f.end !== undefined)) return f;
  let lo = Infinity;
  let hi = -Infinity;
  for (const col of values) for (const v of col) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!(lo <= hi)) return f;
  return { ...f, begin: f.begin ?? lo, end: f.end ?? (hi > (f.begin ?? lo) ? hi : (f.begin ?? lo) + 1) };
}

/** The Y title a draw wears: the height's name when one is set, else undefined (the stage's own caption). */
export const heightTitle = (o: HistOpts | undefined): string | undefined => (o?.height ? HEIGHT_TITLES[o.height] : undefined);

/** The reason the cumulative line is not drawn for this plot, or null (the checkbox is disabled with it). */
export function cumulativeRefusal(stack: boolean, broken: boolean, side = false): string | null {
  if (stack) return "a stacked histogram has no cumulative line";
  if (side) return "a side-by-side histogram has no cumulative line";
  if (broken) return "a histogram with a broken axis has no cumulative line";
  return null;
}
