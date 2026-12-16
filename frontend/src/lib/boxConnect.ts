// The connect line and the curve beside the box of a statistics box plot (plan item 53, S19 and S20). Both are saved inside the box looks
// (`statMarks.box.seriesLooks`, see `lib/boxLook.ts`): the CONNECT line is the plot's, kept on the "all groups" look (`*`), and the CURVE is
// a group's. Lazy-only, like `boxLook`. The screen (`Stage/statBoxConnectPaint.ts`) and the export (`calc/figure_box_connect.py`) read the
// same resolved wire object and the same geometry rules below, pinned by `tests/fixtures/wire/box_connect.json`.
//
// * Connect: a line through the means, medians, one percentile, or the points of one row over the plotted groups. It starts a new line at
//   an empty slot and wherever the sub-group changes, so on nested groups it joins the boxes inside a group only.
// * Curve: a normal or kernel curve to the right of the box, its peak `CURVE_REACH` half widths wide, baseline at the box's right edge.
//   The kernel is the violin's (Scott's rule, 2 bandwidths either side of the data: `calc.statplots.violin_kde`).

import { DASH_KINDS } from "./dashListUi";
import { dashPattern, validDashList } from "./dashList";

export const CONNECT_WHAT = ["mean", "median", "percentile", "points"] as const;
export type ConnectWhat = (typeof CONNECT_WHAT)[number];
/** The connect colour that follows the boxes: a line is drawn in the colour of the box it starts on. */
export const GROUP_COLOR = "group";
export const CURVE_KINDS = ["normal", "kernel"] as const;
export type CurveKind = (typeof CURVE_KINDS)[number];

export interface ConnectLook {
  what: ConnectWhat;
  /** The percentile (0 to 100) of `what: "percentile"`. */
  p?: number;
  /** A hex, or `"group"`: each line takes the colour of the box it starts on (Origin's automatic connect colour). */
  color?: string;
  /** Points across. */
  width?: number;
  line?: (typeof DASH_KINDS)[number];
  dash?: number[];
}
export interface CurveLook {
  kind: CurveKind;
  /** Outline colour; absent = the box's colour. */
  color?: string;
  /** Fill colour; absent = the box's colour. */
  fill?: string;
  fillAlpha?: number;
  /** Outline width in points. */
  width?: number;
}

/** What a connect line and a curve are drawn with when the look sets nothing. */
export const CONNECT_DEFAULTS = { width: 1.5, percentile: 90 } as const;
export const CURVE_DEFAULTS = { width: 1.25, fillAlpha: 0.25 } as const;
export const CURVE_POINTS = 128;
export const CURVE_REACH = 1.2;

const HEX = /^#[0-9a-fA-F]{6}$/;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const colour = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
const isObj = (raw: unknown): raw is Record<string, unknown> => typeof raw === "object" && raw !== null && !Array.isArray(raw);

/** A saved connect line; without a valid `what` (or the percentile it needs) there is none. */
export function cleanConnect(raw: unknown): ConnectLook | undefined {
  if (!isObj(raw) || !(CONNECT_WHAT as readonly unknown[]).includes(raw.what)) return undefined;
  const out: ConnectLook = { what: raw.what as ConnectWhat };
  if (out.what === "percentile") {
    if (!num(raw.p, 0, 100)) return undefined;
    out.p = raw.p;
  }
  if (colour(raw.color)) out.color = raw.color.toLowerCase();
  else if (raw.color === GROUP_COLOR) out.color = GROUP_COLOR;
  if (num(raw.width, 0.1, 10)) out.width = raw.width;
  if (typeof raw.line === "string" && (DASH_KINDS as readonly string[]).includes(raw.line)) {
    if (raw.line !== "custom") out.line = raw.line as ConnectLook["line"];
    else if (validDashList(raw.dash)) Object.assign(out, { line: "custom", dash: [...raw.dash] });
  }
  return out;
}

/** A saved curve; without a valid `kind` there is none. */
export function cleanCurve(raw: unknown): CurveLook | undefined {
  if (!isObj(raw) || !(CURVE_KINDS as readonly unknown[]).includes(raw.kind)) return undefined;
  const out: CurveLook = { kind: raw.kind as CurveKind };
  if (colour(raw.color)) out.color = raw.color.toLowerCase();
  if (colour(raw.fill)) out.fill = raw.fill.toLowerCase();
  if (num(raw.fillAlpha, 0, 1)) out.fillAlpha = raw.fillAlpha;
  if (num(raw.width, 0.1, 10)) out.width = raw.width;
  return out;
}

// ---- the wire ----

export interface ConnectWire {
  what: ConnectWhat;
  p: number;
  /** A hex, or null: the line is drawn in the plot's ink (the screen's text colour; black in the export). */
  color: string | null;
  /** Per plotted group, its box's colour: set when the look's colour is `"group"`, and then a line is drawn in the colour of its first group. */
  colors?: string[];
  width: number;
  dash: number[] | null;
  /** Per plotted group: does a new line start here (an empty slot before it, or another sub-group)? */
  breaks: boolean[];
  /** Where the points of a "points" line stand: each line ends on the DRAWN point (its jitter or column included). Null: the points are
   *  hidden (or the line is not of points) and a line is at the box's centre. */
  at: PointAt | null;
}
/** Per plotted group: the box's half width in slot units, where its points stand (`over`, `left`, `right`), their jitter, and the group's label (the jitter's seed). */
export interface PointAt {
  half: number[];
  where: ("over" | "left" | "right")[];
  jitter: number[];
  labels: string[];
}
export interface CurveWire {
  kind: CurveKind;
  color: string;
  fill: string;
  fill_alpha: number;
  width: number;
  /** The box's half width in slot units. */
  half: number;
}

export function connectWire(c: ConnectLook, breaks: boolean[], at: PointAt | null = null, groupColors?: string[]): ConnectWire {
  const width = c.width ?? CONNECT_DEFAULTS.width;
  const dash = dashPattern(c.line, c.dash, width);
  const grouped = c.color === GROUP_COLOR && groupColors ? { colors: groupColors } : {};
  return { what: c.what, p: c.p ?? CONNECT_DEFAULTS.percentile, color: c.color && c.color !== GROUP_COLOR ? c.color : null, ...grouped, width, dash: dash && dash.length ? dash : null, breaks, at: c.what === "points" ? at : null };
}

export function curveWire(c: CurveLook, base: string, half: number): CurveWire {
  return { kind: c.kind, color: c.color ?? base, fill: c.fill ?? base, fill_alpha: c.fillAlpha ?? CURVE_DEFAULTS.fillAlpha, width: c.width ?? CURVE_DEFAULTS.width, half };
}

// ---- the geometry (twins: `calc/figure_box_connect.py`) ----

/** `[plotted group, value]`; a row line's points also carry the dataset row (the jitter's seed). */
export type Path = ([number, number] | [number, number, number])[];

/** The curve of `values`: the value grid and the height of each point, the peak 1; null under two finite values or without spread. */
export function curveProfile(values: readonly number[], kind: CurveKind): { x: number[]; h: number[] } | null {
  const v = values.filter(Number.isFinite);
  const n = v.length;
  if (n < 2) return null;
  const lo = v.reduce((a, b) => Math.min(a, b), Infinity);
  const hi = v.reduce((a, b) => Math.max(a, b), -Infinity);
  if (hi === lo) return null;
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const grid = (a: number, b: number): number[] => Array.from({ length: CURVE_POINTS }, (_, i) => a + ((b - a) * i) / (CURVE_POINTS - 1));
  let x: number[];
  let d: number[];
  if (kind === "kernel") {
    const bw = n ** -0.2 * sd; // Scott's rule, as scipy's gaussian_kde
    x = grid(lo - 2 * bw, hi + 2 * bw);
    d = x.map((t) => v.reduce((a, b) => a + Math.exp(-0.5 * ((t - b) / bw) ** 2), 0));
  } else {
    x = grid(mean - 3 * sd, mean + 3 * sd);
    d = x.map((t) => Math.exp(-0.5 * ((t - mean) / sd) ** 2));
  }
  const peak = Math.max(...d);
  return peak > 0 ? { x, h: d.map((a) => a / peak) } : null;
}

/** The polylines through one value per plotted group (`[group index, value]`): a line ends at a break and at a value that is not finite. */
export function linePaths(breaks: readonly boolean[], ys: readonly number[]): Path[] {
  const out: Path[] = [];
  let cur: Path = [];
  ys.forEach((y, i) => {
    if (breaks[i] || !Number.isFinite(y)) {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
    if (Number.isFinite(y)) cur.push([i, y]);
  });
  if (cur.length > 1) out.push(cur);
  return out;
}

/** One polyline per dataset row over the groups of a segment; `rows[i]` is plotted group i's `[row, value]` points. A row missing from a group ends its line there. */
export function rowPaths(breaks: readonly boolean[], rows: readonly (readonly (readonly [number, number])[])[]): Path[] {
  const segments: number[][] = [];
  rows.forEach((_, i) => {
    if (breaks[i] || !segments.length) segments.push([]);
    segments[segments.length - 1].push(i);
  });
  const out: Path[] = [];
  for (const seg of segments) {
    const lookup = seg.map((i) => {
      // levels-allowlist: dataset row index -> value of one group, not the levels of a column
      const m = new Map<number, number>();
      for (const [r, v] of rows[i]) if (!m.has(r)) m.set(r, v);
      return m;
    });
    const ids = lookup.flatMap((m) => [...m.keys()]).sort((a, b) => a - b); // the dataset rows of the segment, each once
    for (const row of ids.filter((r, k) => r !== ids[k - 1])) {
      let cur: Path = [];
      seg.forEach((i, k) => {
        const v = lookup[k].get(row);
        if (v !== undefined && Number.isFinite(v)) cur.push([i, v, row]);
        else {
          if (cur.length > 1) out.push(cur);
          cur = [];
        }
      });
      if (cur.length > 1) out.push(cur);
    }
  }
  return out;
}

// ---- the curve of a group, computed once ----

export type Profile = { x: number[]; h: number[] } | null;
const profiles = new WeakMap<object, Map<CurveKind, Profile>>();

/** `curveProfile` of the group `key` (the draw's own group object), computed once per group and kind: a repaint (a hover, a resize) reads it back. */
export function cachedProfile(key: object, values: () => readonly number[], kind: CurveKind): Profile {
  let byKind = profiles.get(key);
  if (!byKind) profiles.set(key, (byKind = new Map()));
  if (!byKind.has(kind)) byKind.set(kind, curveProfile(values(), kind));
  return byKind.get(kind) ?? null;
}
