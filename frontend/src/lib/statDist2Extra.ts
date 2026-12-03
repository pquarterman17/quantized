// Opt-in Stat Stage options of the marginal and ridgeline plots, persisted as ONE sparse object on
// `StatPicks.dist2Extra` (absent = every default, byte-identical to before):
//   - `binX` / `binY`: the marginal histogram strips take bins of one fixed width (and an optional
//     start) on that axis instead of the named bin rule (`calc/statplots_binwidth.py`);
//   - `ridgeColors`: palette entries the ridgeline replaces BY INDEX (`calc/statplots_ridge_style.py`),
//     `ridgeLegend`: a legend of the ridges, `ridgeTitle`: the ridgeline's x axis title;
//   - the ridgeline's look and window: `ridgeMin` / `ridgeMax` (value-axis limits, either may be absent), `ridgeCut` (bandwidths a
//     density extends past its data), `ridgeAlpha` (fill opacity) and `ridgeOutline` (an outline over the fill).
//
// The eager sanitizer (`plotviewSanitize.sanitizeStatPicks`) only keeps a plain object here, to cost the
// startup bundle almost nothing; EVERY value is re-validated by `cleanDist2Extra` where it is read (this
// lazy module), so a malformed saved value is dropped to its default, never drawn and never thrown.

import { axisLimitRefusal, binStartRefusal, binWidthRefusal, paretoCutoffRefusal, ridgeAlphaRefusal, ridgeCutRefusal } from "./statOptionRules";
import { cleanQQOpts, type QQOpts } from "./statQQOpts";

export interface BinSpec {
  width: number;
  /** The left edge of the first bin; absent = the axis's smallest value. */
  start?: number;
}
export interface Dist2Extra {
  binX?: BinSpec;
  binY?: BinSpec;
  /** Palette entry `i` is replaced by `ridgeColors[i]` (`#rrggbb`); null keeps the palette's. */
  ridgeColors?: (string | null)[];
  ridgeLegend?: boolean;
  ridgeTitle?: string;
  /** The ridgeline's value-axis limits (either may be absent; both set means min < max), the bandwidths each density
   *  extends past its data (absent: 2), the fill opacity (absent: 0.7) and an outline over the fill. Absent = today's figure. */
  ridgeMin?: number;
  ridgeMax?: number;
  ridgeCut?: number;
  ridgeAlpha?: number;
  ridgeOutline?: boolean;
  /** Pareto: the opt-in cut-off reference at this cumulative percent (0 < p < 100), and the right axis title ("Cumulative %"). */
  paretoCutoff?: number;
  paretoRightTitle?: string;
  /** Pareto: the bars' fill and the cumulative line's colour (`#rrggbb`); absent = the theme's series colours. */
  paretoBarColor?: string;
  paretoLineColor?: string;
  /** The Q-Q plot's orientation, reference line and confidence band (`lib/statQQOpts`). */
  qq?: QQOpts;
  /** An Origin page's decoded axis titles (`lib/originStatAxes`): the text replaces the stage's generic label; "" (a ridgeline's
   *  proven-hidden x title) draws none. Absent = the generic label. */
  xTitle?: string;
  yTitle?: string;
  /** An Origin box / violin / strip page's tick labels, one per box in plot order (`OriginFigure.stat_tick_labels`: the page's
   *  prefix and label row). Equal neighbours are drawn as ONE merged cell (`lib/statMarks.cellTiers`); a "group by" pick or a box count
   *  that no longer matches drops them. Absent = the column names. */
  tickLabels?: string[];
  /** The same page's position of each box inside its sub-group (`OriginFigure.stat_groups`): the box colours repeat by it
   *  (`colorLevels`), as Origin's do. Absent = one colour per box. */
  subPos?: number[];
}

/** The palette entries a ridgeline may replace (the palette's own length: a longer list would paint repeated levels differently). */
export const MAX_RIDGE_COLORS = 8;
const MAX_TITLE = 200;
const HEX = /^#[0-9a-fA-F]{6}$/;

const cleanBin = (v: unknown): BinSpec | undefined => {
  if (typeof v !== "object" || v === null) return undefined;
  const { width, start } = v as Record<string, unknown>;
  if (typeof width !== "number" || binWidthRefusal(width) !== null) return undefined;
  return typeof start === "number" && binStartRefusal(start) === null ? { width, start } : { width };
};

/** A saved `dist2Extra`, each field kept only when well formed; `{}` for anything else. Never throws. */
export function cleanDist2Extra(v: unknown): Dist2Extra {
  const o = (typeof v === "object" && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const out: Dist2Extra = {};
  const bx = cleanBin(o.binX);
  const by = cleanBin(o.binY);
  if (bx) out.binX = bx;
  if (by) out.binY = by;
  const rc = o.ridgeColors;
  if (Array.isArray(rc) && rc.length <= MAX_RIDGE_COLORS) {
    const colors = rc.map((c) => (typeof c === "string" && HEX.test(c) ? c : null));
    if (colors.some(Boolean)) out.ridgeColors = colors;
  }
  if (o.ridgeLegend === true) out.ridgeLegend = true;
  if (o.ridgeOutline === true) out.ridgeOutline = true;
  const num = (v: unknown, refusal: (n: number) => string | null) => (typeof v === "number" && refusal(v) === null ? v : undefined);
  const lo = num(o.ridgeMin, axisLimitRefusal);
  const hi = num(o.ridgeMax, axisLimitRefusal);
  if (lo === undefined || hi === undefined || lo < hi) { // a window with no width is dropped whole: the default range
    if (lo !== undefined) out.ridgeMin = lo;
    if (hi !== undefined) out.ridgeMax = hi;
  }
  const cut = num(o.ridgeCut, ridgeCutRefusal);
  if (cut !== undefined) out.ridgeCut = cut;
  const alpha = num(o.ridgeAlpha, ridgeAlphaRefusal);
  if (alpha !== undefined) out.ridgeAlpha = alpha;
  const qq = cleanQQOpts(o.qq);
  if (qq) out.qq = qq;
  if (typeof o.ridgeTitle === "string" && o.ridgeTitle.trim() && o.ridgeTitle.length <= MAX_TITLE) out.ridgeTitle = o.ridgeTitle;
  for (const k of ["xTitle", "yTitle"] as const) if (typeof o[k] === "string" && (o[k] as string).length <= MAX_TITLE) out[k] = o[k] as string;
  const tl = o.tickLabels;
  if (Array.isArray(tl) && tl.length >= 2 && tl.length <= 256 && tl.every((t) => typeof t === "string" && t !== "" && t.length <= 120)) out.tickLabels = tl as string[];
  const sp = o.subPos;
  if (Array.isArray(sp) && sp.length >= 2 && sp.length <= 256 && sp.every((k) => Number.isInteger(k) && k >= 0 && k < 64)) out.subPos = sp as number[];
  if (typeof o.paretoCutoff === "number" && paretoCutoffRefusal(o.paretoCutoff) === null) out.paretoCutoff = o.paretoCutoff;
  if (typeof o.paretoRightTitle === "string" && o.paretoRightTitle.trim() && o.paretoRightTitle.length <= 80) out.paretoRightTitle = o.paretoRightTitle;
  for (const k of ["paretoBarColor", "paretoLineColor"] as const) if (typeof o[k] === "string" && HEX.test(o[k] as string)) out[k] = (o[k] as string).toLowerCase();
  return out;
}

/** `patch` merged into `cur` and cleaned; a key set to `undefined` is removed; undefined when nothing is left. */
export function mergeDist2Extra(cur: unknown, patch: Partial<Dist2Extra>): Dist2Extra | undefined {
  const merged = cleanDist2Extra({ ...cleanDist2Extra(cur), ...patch });
  return Object.keys(merged).length ? merged : undefined;
}

/** A marginal axis's bin spec on the wire (`{width, start?}`); the request carries it only when set. */
export const binWire = (b: BinSpec | undefined) => (b ? { width: b.width, ...(b.start != null ? { start: b.start } : {}) } : undefined);

/** The marginal request's bin fields (`bin_x` / `bin_y`), only those set. */
export function marginalBinFields(e: Pick<Dist2Extra, "binX" | "binY"> | undefined) {
  const x = binWire(e?.binX);
  const y = binWire(e?.binY);
  return { ...(x ? { bin_x: x } : {}), ...(y ? { bin_y: y } : {}) };
}

/** The colour of palette level `level`: the replaced entry, else the palette's (`fallback`). */
export const ridgeColorOf = (colors: readonly (string | null)[] | undefined, level: number, fallback: (i: number) => string): string =>
  colors?.[level] ?? fallback(level);

/** The legend of a ridgeline: one row per ridge, its group name in the ridge's colour (`ridge_legend_rows`'s twin). */
export const ridgeLegendRows = (labels: readonly string[], colorOf: (k: number) => string) =>
  labels.map((label, k) => ({ label: label || `group ${k + 1}`, color: colorOf(k) }));

/** The ridgeline's look and window as the draw carries them (only what is set), from the saved extra. */
export const ridgeLookDraw = (e: Dist2Extra | undefined) => ({
  ...(e?.ridgeMin !== undefined ? { xMin: e.ridgeMin } : {}), ...(e?.ridgeMax !== undefined ? { xMax: e.ridgeMax } : {}),
  ...(e?.ridgeCut !== undefined ? { cut: e.ridgeCut } : {}), ...(e?.ridgeAlpha !== undefined ? { alpha: e.ridgeAlpha } : {}),
  ...(e?.ridgeOutline ? { outline: true } : {}),
});

/** The same, as the export request's ridgeline fields (`x_min`, `x_max`, `cut`, `alpha`, `outline`; `RidgeLook`). */
export const ridgeLookWire = (d: { xMin?: number; xMax?: number; cut?: number; alpha?: number; outline?: boolean }) => ({
  ...(d.xMin !== undefined ? { x_min: d.xMin } : {}), ...(d.xMax !== undefined ? { x_max: d.xMax } : {}),
  ...(d.cut !== undefined ? { cut: d.cut } : {}), ...(d.alpha !== undefined ? { alpha: d.alpha } : {}),
  ...(d.outline ? { outline: true } : {}),
});
