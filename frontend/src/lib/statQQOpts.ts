// Opt-in Q-Q options of the Stat Stage, persisted as the sparse object `StatPicks.dist2Extra.qq`
// (absent = the defaults: theoretical quantiles on X, the least-squares line, no band). Validated
// where read (`cleanQQOpts`, from `statDist2Extra.cleanDist2Extra`), so a malformed saved value is
// dropped to its default, never drawn and never thrown. The numbers come from the backend
// (`calc/statplots_qq.py`); this module only names the options, builds the request fields both the
// screen route and the export send, and lays the vertices out (`qqGeometry`, the twin of
// `calc/figure_qq.qq_geometry`, pinned by `tests/fixtures/wire/stat_qq.json`).

import { qqLevelRefusal } from "./statOptionRules";
import { cleanQQStats, type QQStatRow } from "./statQQBox";
import { cleanQQLooks, qqLookFields, type QQLooks } from "./statQQLooks";

export type QQLine = "ls" | "quartile" | "moment";
export type QQBandMethod = "order" | "wald";
export interface QQOpts extends QQLooks {
  /** "data": the sample on X and the theoretical quantiles on Y; absent = theoretical on X. */
  orientation?: "data";
  /** Absent = least squares. */
  line?: "quartile" | "moment";
  band?: { method: QQBandMethod; level: number };
  /** The statistics box (`lib/statQQBox`): which rows, in the canonical order; absent = no box. */
  stats?: QQStatRow[];
  /** The legend (F-932): the names of the points, the line and the two band edges, in that order; absent = no legend. */
  legend?: string[];
}

/** The names Origin's own Q-Q legend shows (the derived sheet's column comments): what the legend control switches on. */
export const QQ_LEGEND_NAMES = ["Expected Value", "Reference Line", "Lower Percentiles", "Upper Percentiles"];
const cleanLegend = (v: unknown): string[] | undefined =>
  Array.isArray(v) && v.length === 4 && v.every((s) => typeof s === "string" && s.trim() !== "" && s.length <= 80) ? (v as string[]) : undefined;

export const QQ_LINE_LABELS: Record<QQLine, string> = { ls: "least squares", quartile: "quartile (Q1-Q3)", moment: "mean and SD" };
export const QQ_BAND_LABELS: Record<QQBandMethod, string> = { order: "order statistics", wald: "normal theory (normal only)" };
export const DEFAULT_QQ_LEVEL = 0.95;

/** A saved `qq` object, each field kept only when well formed; undefined when nothing is set. */
export function cleanQQOpts(v: unknown): QQOpts | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const out: QQOpts = {};
  if (o.orientation === "data") out.orientation = "data";
  if (o.line === "quartile" || o.line === "moment") out.line = o.line;
  const b = o.band as Record<string, unknown> | null | undefined;
  if (b && (b.method === "order" || b.method === "wald") && typeof b.level === "number" && qqLevelRefusal(b.level) === null) {
    out.band = { method: b.method, level: b.level };
  }
  const stats = cleanQQStats(o.stats);
  if (stats) out.stats = stats;
  Object.assign(out, cleanQQLooks(o));
  const legend = cleanLegend(o.legend);
  if (legend) out.legend = legend;
  return Object.keys(out).length ? out : undefined;
}

/** The fields the `/api/statplots/qq` request adds to `{data, dist}` (only the non-default ones). */
export function qqRequestFields(o: QQOpts | undefined) {
  return { ...(o?.line ? { line: o.line } : {}), ...(o?.band ? { band: o.band.method, level: o.band.level } : {}) };
}

export interface QQGeometryInput {
  theo: number[];
  obs: number[];
  slope: number;
  intercept: number;
  /** `axis: "sample"` (Origin's vertical interval): the edges are on the theoretical axis, at each sample value. */
  band?: { lower: number[]; upper: number[]; axis?: string } | null;
  orientation?: "data";
  /** A log value axis (`calc.statplots_log`): the fit is of ln(value), so the line is `ln y = slope * t + intercept`. */
  log?: boolean;
}
export type Vertex = [number, number];
export interface QQGeometry {
  points: Vertex[];
  line: Vertex[];
  lower?: Vertex[];
  upper?: Vertex[];
}

/** Vertices of the points, the reference line (smallest to largest theoretical quantile) and the band
 *  edges, in plot (x, y) order; `orientation: "data"` swaps every vertex. */
export function qqGeometry(d: QQGeometryInput): QQGeometry {
  const [t0, t1] = [Math.min(...d.theo), Math.max(...d.theo)]; // the line spans the data's theoretical range, as the export's
  const swap = d.orientation === "data";
  const at = (t: number) => (d.log ? Math.exp(d.slope * t + d.intercept) : d.slope * t + d.intercept);
  const v = (x: number, y: number): Vertex => (swap ? [y, x] : [x, y]);
  const g: QQGeometry = {
    points: d.theo.map((t, i) => v(t, d.obs[i])),
    line: [v(t0, at(t0)), v(t1, at(t1))],
  };
  if (d.band) {
    const b = d.band;
    const edge = (e: number[]): Vertex[] => (b.axis === "sample" ? e.map((z, i) => v(z, d.obs[i])) : d.theo.map((t, i) => v(t, e[i])));
    g.lower = edge(b.lower);
    g.upper = edge(b.upper);
  }
  return g;
}

/** The export request's `dist3` for a Q-Q plot (the screen's options; defaults spelled out). */
export function qqExportFields(o: QQOpts | undefined, dist: string, valueLabel: string) {
  const data = o?.orientation === "data";
  const theory = `Theoretical quantiles (${dist})`;
  const sample = `Sample quantiles (${valueLabel})`;
  return {
    dist3: {
      type: "qq" as const,
      orientation: data ? ("data" as const) : ("theory" as const),
      line: o?.line ?? ("ls" as const),
      ...(o?.band ? { band: o.band.method, level: o.band.level } : {}),
      ...(o?.stats ? { stats: o.stats } : {}),
      ...qqLookFields(o),
      ...(o?.legend ? { legend: o.legend } : {}),
    },
    x_label: data ? sample : theory,
    y_label: data ? theory : sample,
  };
}
