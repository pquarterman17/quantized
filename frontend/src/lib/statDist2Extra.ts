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

import { axisLimitRefusal, binStartRefusal, binWidthRefusal, paretoCutoffRefusal, paretoRightMaxRefusal, ridgeAlphaRefusal, ridgeCutRefusal } from "./statOptionRules";
import { cleanLegendBind, cleanLegendLabels, cleanStars, cleanXBox, type LegendBind, type StarSet, type XBox } from "./statPageMarks";
import { cleanHistOpts, type HistFixed, type HistHeight } from "./statHistOpts";
import { BOX_QUANTILES, type BoxQuantile } from "./boxRule";
import { cleanQQOpts, type QQOpts } from "./statQQOpts";
import type { MarginalKind } from "./statMarginal";
import { QQ_DASHES, type QQDash } from "./statQQLooks";
import { cleanRightAxis, type RightAxisPicks } from "./statRightAxis";
import { cleanPairedLook, type PairedImportLook } from "./statPairedLook";
import { cleanBarValue, type BarValueLook } from "./statBarValueLook";
import { cleanFrameSides, type FrameSide } from "./statFrameSides";

const MARGINAL_STRIP_KINDS: readonly string[] = ["histogram", "box", "rug", "density", "violin"];

/** The row of a column's labels that names its box: Origin's Comments or Long name, the Units, or a label row of the file
 *  (`row:<index>`, `lib/labelRows`). Unknown names are dropped where read (an older release draws the column names). */
export type StatLabelRow = "comments" | "long_name" | "units" | `row:${number}`;
export const isStatLabelRow = (v: unknown): v is StatLabelRow => v === "comments" || v === "long_name" || v === "units" || (typeof v === "string" && /^row:\d{1,4}$/.test(v));

export interface BinSpec {
  width: number;
  /** The left edge of the first bin; absent = the axis's smallest value. */
  start?: number;
}
export interface Dist2Extra extends RightAxisPicks {
  /** The marginal's RIGHT strip kind when it differs from the top strip's (the `marginal` pick): Origin lets them differ (F-899). Absent = both follow the pick. */
  kindRight?: MarginalKind;
  /** The marginal box strips' quartile rule (`lib/boxRule`; F-603: Origin's own default is `avg`). Absent = linear. */
  boxQuantile?: BoxQuantile;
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
  /** Pareto: the cumulative line's dash kind (F-930); absent = solid. */
  paretoLineDash?: QQDash;
  /** Pareto: the data labels Origin drew on the bars (F-1470, the `barValueOrigin` look of a column) and their colour. */
  paretoBarValue?: BarValueLook;
  paretoBarValueColor?: string;
  /** Pareto, Origin's older ParetoBin layout (F-920): keep the sheet's category order (no sort); the cumulative line on the
   *  bar centres from the first bar; the top of the right axis (>= 100, ticks stay 0 to 100). Absent = the plain Pareto. */
  paretoKeepOrder?: true;
  paretoCentreLine?: true;
  paretoRightMax?: number;
  /** The histogram's fixed bins, bar height and cumulative-percent line (`lib/statHistOpts`); absent = the bin rule, a count. */
  histFixed?: HistFixed;
  histHeight?: HistHeight;
  histCum?: true;
  /** The Q-Q plot's orientation, reference line and confidence band (`lib/statQQOpts`). */
  qq?: QQOpts;
  /** An Origin page's decoded axis titles (`lib/originStatAxes`): the text replaces the stage's generic label; "" (a ridgeline's
   *  proven-hidden x title) draws none. Absent = the generic label. */
  xTitle?: string;
  yTitle?: string;
  /** An Origin box / violin / strip page's tick-label RULE (`OriginFigure.stat_label_row` / `stat_label_prefix`): the stage reads each
   *  drawn column's text LIVE (`statLiveText`), so a reordered, removed, renamed or swapped column keeps its own name. A "group by" pick
   *  or a column with no text in that row drops it (the column names for all). Absent = the column names. */
  labelRow?: StatLabelRow;
  labelPrefix?: string;
  /** An Origin page's tick names from a dataset (`OriginFigure.tick_names.x`, F-1321): the names at the slots 1, 2, 3 ... in order. */
  tickNames?: string[];
  /** "comments": the columns of a run of equal comments are one group, and the box colours repeat by a column's place in its run. */
  groupRow?: "comments";
  /** An Origin page whose top labels show the Comments row: the header band over the frame, Origin's default fill (`components/Stage/statHeaderBand`, F-1480). */
  headerBand?: true;
  /** The page's colour legend entries and its significance stars with their binding, and the switch that hides the stars (`lib/statPageMarks`). */
  legendLabels?: string[];
  /** What the legend entries name (`LegendBind`), and the sheet's X column drawn as a box (`XBox`, `xBoxHidden`: the user took it out). */
  legendBind?: LegendBind;
  xBox?: XBox;
  xBoxHidden?: true;
  /** An Origin page with proven box positions (`lib/statGroupPositions`): the pitch inside a group, in slots. */
  groupPitch?: number;
  stars?: StarSet;
  starsHidden?: true;
  /** An imported dots-plus-a-line-per-row page's paired look: markers, line, legend key, no X labels (`lib/statPairedLook`, F-1236). */
  pairedLook?: PairedImportLook;
  /** An imported page whose layer draws fewer than four axis lines: the frame is drawn on these sides only (`lib/statFrameSides`, F-1260). */
  frameSides?: FrameSide[];
  /** An imported page's tick-label decimals per axis (`tick_decimals`, F-1262): n places, or -1 = Origin's automatic (as many as the tick step needs, for every number alike). */
  axisDecimals?: { x?: number; y?: number };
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
  if (BOX_QUANTILES.includes(o.boxQuantile as BoxQuantile) && o.boxQuantile !== "linear") out.boxQuantile = o.boxQuantile as BoxQuantile;
  if (by) out.binY = by;
  if (typeof o.kindRight === "string" && MARGINAL_STRIP_KINDS.includes(o.kindRight)) out.kindRight = o.kindRight as MarginalKind;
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
  Object.assign(out, cleanHistOpts(o));
  const qq = cleanQQOpts(o.qq);
  if (qq) out.qq = qq;
  if (typeof o.ridgeTitle === "string" && o.ridgeTitle.trim() && o.ridgeTitle.length <= MAX_TITLE) out.ridgeTitle = o.ridgeTitle;
  for (const k of ["xTitle", "yTitle"] as const) if (typeof o[k] === "string" && (o[k] as string).length <= MAX_TITLE) out[k] = o[k] as string;
  if (isStatLabelRow(o.labelRow)) out.labelRow = o.labelRow;
  if (out.labelRow && typeof o.labelPrefix === "string" && o.labelPrefix !== "" && o.labelPrefix.length <= 40) out.labelPrefix = o.labelPrefix;
  if (Array.isArray(o.tickNames) && o.tickNames.length > 0 && o.tickNames.length <= 50 && o.tickNames.every((t) => typeof t === "string" && t.length <= 100)) out.tickNames = o.tickNames as string[];
  if (o.groupRow === "comments") out.groupRow = "comments";
  if (o.headerBand === true) out.headerBand = true;
  const legend = cleanLegendLabels(o.legendLabels);
  const stars = cleanStars(o.stars);
  const bind = cleanLegendBind(o.legendBind, legend);
  const xBox = cleanXBox(o.xBox);
  if (xBox) out.xBox = xBox;
  if (xBox && o.xBoxHidden === true) out.xBoxHidden = true;
  if (typeof o.groupPitch === "number" && o.groupPitch >= 0.3 && o.groupPitch <= 1) out.groupPitch = o.groupPitch;
  if (bind) out.legendBind = bind;
  if (legend) out.legendLabels = legend;
  if (stars) out.stars = stars;
  if (stars && o.starsHidden === true) out.starsHidden = true;
  if (typeof o.paretoCutoff === "number" && paretoCutoffRefusal(o.paretoCutoff) === null) out.paretoCutoff = o.paretoCutoff;
  if (typeof o.paretoRightTitle === "string" && o.paretoRightTitle.trim() && o.paretoRightTitle.length <= 80) out.paretoRightTitle = o.paretoRightTitle;
  for (const k of ["paretoBarColor", "paretoLineColor"] as const) if (typeof o[k] === "string" && HEX.test(o[k] as string)) out[k] = (o[k] as string).toLowerCase();
  if (QQ_DASHES.includes(o.paretoLineDash as QQDash) && o.paretoLineDash !== "solid") out.paretoLineDash = o.paretoLineDash as QQDash;
  const value = cleanBarValue(o.paretoBarValue);
  if (value) out.paretoBarValue = value;
  if (value && typeof o.paretoBarValueColor === "string" && HEX.test(o.paretoBarValueColor)) out.paretoBarValueColor = o.paretoBarValueColor.toLowerCase();
  if (o.paretoKeepOrder === true) out.paretoKeepOrder = true;
  if (o.paretoCentreLine === true) out.paretoCentreLine = true;
  if (typeof o.paretoRightMax === "number" && paretoRightMaxRefusal(o.paretoRightMax) === null) out.paretoRightMax = o.paretoRightMax;
  const pairedLook = cleanPairedLook(o.pairedLook);
  if (pairedLook) out.pairedLook = pairedLook;
  const frameSides = cleanFrameSides(o.frameSides);
  if (frameSides) out.frameSides = frameSides;
  const dec = o.axisDecimals as { x?: unknown; y?: unknown } | undefined;
  const n = (v: unknown) => (Number.isInteger(v) && (v as number) >= -1 && (v as number) <= 15 ? (v as number) : undefined);
  if (dec && typeof dec === "object" && (n(dec.x) !== undefined || n(dec.y) !== undefined)) out.axisDecimals = { ...(n(dec.x) !== undefined ? { x: n(dec.x) } : {}), ...(n(dec.y) !== undefined ? { y: n(dec.y) } : {}) };
  Object.assign(out, cleanRightAxis(o)); // F-967: the columns on a right-hand Y of a box / violin plot, its span, step and title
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

/** The marginal request's box rule field (`box_rule`), only when a non-default quartile rule is set. */
export const marginalBoxFields = (e: Pick<Dist2Extra, "boxQuantile"> | undefined) => (e?.boxQuantile ? { box_rule: { quantile: e.boxQuantile } } : {});

/** The right strip's kind: its own when set, else the top strip's `kind`. */
export const rightStripKind = (kind: MarginalKind, e: Pick<Dist2Extra, "kindRight"> | undefined): MarginalKind => e?.kindRight ?? kind;

/** The marginal request's `kind_right` field, only when the right strip's kind differs from the top strip's (`kind`). */
export const marginalKindFields = (kind: MarginalKind, e: Pick<Dist2Extra, "kindRight"> | undefined) =>
  e?.kindRight && e.kindRight !== kind ? { kind_right: e.kindRight } : {};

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
