// Axis tick-label format contract, moved verbatim out of lib/types.ts (its
// line pin) when the figures-audit #6 Axis dialog added its optional extras.
// lib/types.ts re-exports every name here. Pure, dependency-free.

import type { AxisLines } from "./axisLines";

/** Axis tick number format. `auto` = increment-aware locale-grouped labels
 *  (MAIN #20: overrides uPlot's own default formatter, which caps at 3
 *  fraction digits regardless of the actual tick spacing — see
 *  `uplotOpts.ts`'s `autoTickValues` doc for the owner bug this fixes);
 *  `fixed` = `toFixed(digits)`; `sci` = `toExponential(digits)`; `eng` =
 *  engineering notation (mantissa in [1,1000), exponent a multiple of 3,
 *  e.g. `12.3e-6`). `digits` is the decimal/mantissa count for
 *  fixed/sci/eng — ignored (uPlot-style adaptive) for `auto`. Every
 *  non-auto mode still FLOORS its decimal/mantissa count at whatever the
 *  actual tick increment needs, so `digits` sets a minimum, not an exact
 *  count (`tickFormatter`'s `Math.max(digits, decimalsForIncrement(...))`).
 *  `clock` = seconds since midnight as a time of day, never a date
 *  (`lib/clockTicks.ts`): what `auto` draws on a time-of-day X
 *  (`dateAwareXFmt`), never picked or stored on its own -- the saved-view
 *  mode lists leave it out, and on such an X `auto` IS the clock. */
export type TickMode = "auto" | "fixed" | "sci" | "eng" | "date" | "time" | "datetime" | "clock";

export interface AxisFormat {
  mode: TickMode;
  digits: number;
  /** Figures-audit #6 (the Axis dialog), all optional, all screen AND export
   *  (`lib/axisExtras.ts`, `calc/axis_extras.py`): tick labels show
   *  value ÷ `divide`, with "×divide" at the axis end; */
  divide?: number;
  /** `false`: no "×divide" text, as Origin's own "Divide by" draws none (an
   *  imported Origin axis, `lib/originTickDivide.ts`); absent = shown; */
  divideMark?: boolean;
  /** minor ticks between majors (0/absent = none); */
  minor?: number;
  /** tick-mark direction (absent = "out", today's look); */
  ticks?: "in" | "out" | "both";
  /** tick-label font size, pt; */
  size?: number;
  /** "e" on a log axis = Origin's "Ln" scale: majors at powers of e; "2" =
   *  Origin's "Log2": majors at powers of 2 (gap audit 4 G17). */
  base?: "e" | "2";
  /** Gap audit 4 G17 (`lib/axisScales.ts`, `calc/axis_scales.py`): on a
   *  LINEAR axis, Origin's "Probability" scale -- positions by the normal
   *  quantile (probit) of a fraction in (0, 1) or a percent in (0, 100); */
  prob?: "fraction" | "percent" | "probit" | "logit";
  // (item 54, P5, `lib/axisScales.ts`: "probit" and "logit" are Origin's Probit and Logit scales, values in percent. An older
  // release drops these two values and draws a plain linear axis with the true tick labels.)
  /** The decimal ("fixed") format's number looks (`lib/tickFormats.ts`, `calc/number_pattern.py`): commas in the
   *  integer digits; percent (the value x 100 and a "%": 0.5 reads "50%"); a custom pattern (the worksheet's own
   *  language, lib/columnProps.ts), which then decides every digit. Ride on mode "fixed", so an older release
   *  that drops them still draws the true values as plain decimals. */
  /** Origin's Offset reciprocal scale on a LINEAR axis (`lib/axisOffsetRecip.ts`, `calc/axis_offset_recip.py`): a value v sits at -1 / (v + c); c is this number. */
  recipOffset?: number;
  /** The axis shows its column's levels as categories (P6, `lib/catLevels.ts`): a numeric column picked as Category. A text column needs no key. */
  category?: boolean;
  /** Tick labels from a column (P29, `lib/labelColumn.ts`): the column's NAME; a tick at each row's axis value, labelled with the row's text. */
  labelFrom?: string;
  thousands?: boolean;
  percent?: boolean;
  pattern?: string;
  /** explicit major tick positions, with an optional label for each (a blank
   *  or missing label keeps the number); */
  custom?: CustomTicks;
  /** text before / after every NUMERIC tick label ("$", " K", "%"); a
   *  custom-text label (`custom.labels`) stays literal. Screen
   *  (`lib/axisExtras.ts`) and export (`calc/axis_extras.py`). */
  prefix?: string;
  suffix?: string;
  /** the axis drawn crossing the OTHER axis at this value (Origin's "axis
   *  position at", e.g. Y at X = 0), clamped to the frame when off view. */
  cross?: number;
  /** Axis breaks on a LINEAR Y / Y2 axis: each `[lo, hi]` stretch is elided
   *  and a break mark drawn in its place (`lib/axisBreaks.ts`,
   *  `calc/axis_breaks.py`). Sorted, non-overlapping, at most `MAX_AXIS_BREAKS`.
   *  The X axis breaks as side-by-side panels instead (`lib/facet.ts`). */
  breaks?: [number, number][];
  /** How the breaks are drawn (`lib/axisBreakLook.ts`, validated where it is read): `rows` give a break (named by its own `at` = from)
   *  its gap (% of the axis), the share of the axis the part after it takes (%) and that part's own step; `one` = an X axis
   *  breaks as ONE axis with a gap (absent = the side-by-side panels command). */
  breakLook?: BreakLook;
  /** Gap #5 (the Axis dialog, Lane 3) -- screen `lib/axisStyleExtras.ts`,
   *  export `calc/axis_style.py`: draw this Y / Y2 axis high-to-low (X uses
   *  `PlotView.xReversed`); */
  reverse?: boolean;
  /** Anchored majors on a LINEAR axis (plan item 24): ticks at `anchor + k * step`, for the step the axis
   *  already uses. Screen `lib/axisAnchorTicks.ts`, export `calc/axis_anchor.py`. */
  anchor?: number;
  /** Y only (plan item 24, Origin's "link axis length to the XY ratio"): one X unit is as long as one Y
   *  unit, on linear X and Y -- the axis with the smaller span is widened about its centre, nothing
   *  is cropped. Screen `lib/axisEqualAspect.ts`, export `calc/axis_style.py`. */
  equal?: boolean;
  /** `false` on a Y / Y2 axis that carries bars: the automatic range stays tight about the values (a spread-out set still shows zero) instead
   *  of always standing the bars on zero. Only the deviation is stored: absent = zero in view, the default (Axis popup "Include zero"; screen
   *  `lib/barZeroOff.ts`, export `calc/figure_bar_kinds.include_zero`). An older release draws its own range rule, which is this one. */
  includeZero?: false;
  /** X tick labels rotated this many degrees counter-clockwise (-90..90); */
  rotate?: number;
  /** the axis line, ticks and labels pushed outward from the frame, pt; */
  offset?: number;
  /** per-axis grid lines, replacing the plot's grid on/off for this axis; */
  grid?: AxisGrid;
  /** X only: a second X axis along the top showing a transform of X. */
  top?: TopAxis;
  /** Item 54: the axis line, tick look and opposite side (`lib/axisLines.ts`, `calc/axis_lines.py`). */
  lines?: AxisLines;
}

/** Grid dash kinds: the first two predate the shared dash list (`lib/dashList.ts`), the rest are its names. */
export type GridDash = "solid" | "dash" | "dot" | "dashdot" | "dashdotdot" | "shortdash" | "shortdot" | "shortdashdot";
const GRID_DASHES = "dash dot dashdot dashdotdot shortdash shortdot shortdashdot";

export interface AxisGrid {
  major: boolean;
  minor: boolean;
  /** `#rrggbb`; absent = the theme's grid colour. */
  color?: string;
  dash?: GridDash;
  /** Item 54: major line width, pt (absent = 1 px), and the minor lines' own look (absent = the major's). */
  width?: number;
  minorColor?: string;
  minorWidth?: number;
  minorDash?: GridDash;
}

export interface CustomTicks {
  at: number[];
  labels?: string[];
}

/** At most this many custom ticks (a typed list, not a data column). */
export const MAX_CUSTOM_TICKS = 50;

/** `raw` as valid custom ticks -- finite, distinct positions (at most
 *  `MAX_CUSTOM_TICKS`) with labels index-aligned -- or `undefined`. A list
 *  with any invalid entry is refused whole, never repaired: a label that
 *  slid onto its neighbour's position would mislabel the axis. */
export function normalizeCustomTicks(raw: unknown): CustomTicks | undefined {
  const c = raw as Partial<CustomTicks> | null | undefined;
  if (!c || typeof c !== "object" || !Array.isArray(c.at) || c.at.length === 0 || c.at.length > MAX_CUSTOM_TICKS) return undefined;
  if (!c.at.every((v) => typeof v === "number" && Number.isFinite(v)) || new Set(c.at).size !== c.at.length) return undefined;
  const labels = c.labels;
  if (labels !== undefined && (!Array.isArray(labels) || labels.length > c.at.length || !labels.every((l) => typeof l === "string" && l.length <= 100))) return undefined;
  return { at: [...c.at], ...(labels?.some((l) => l.trim()) ? { labels: [...labels] } : {}) };
}

/** `reciprocal`: factor / x (1/T, 1000/T); `dspacing`: Bragg d = λ / (2 sin θ)
 *  for x = 2θ in degrees and λ = `wavelength` (Å); `linear`: factor·x + shift. */
export interface TopAxis {
  kind: "reciprocal" | "dspacing" | "linear" | "expr";
  /** `expr`: any expression f(x) of the bottom axis (1240/x, sqrt(x)). */
  expr?: string;
  factor?: number;
  shift?: number;
  /** Linear only: a typed range of the top axis, kept when the bottom X axis is autoscaled. Each renderer maps the bottom axis' minimum to `from`
   *  and its maximum to `to` over the range it draws (`lib/axisTopRange.ts`); absent on every document that saves `factor` / `shift`. */
  rangeFrom?: number;
  rangeTo?: number;
  wavelength?: number;
  title?: string;
  /** Tick spacing in the top axis' own unit (absent = automatic), decimals of its labels, and one colour for its line, ticks and labels. */
  /** Linear only: curves flagged `topX` are drawn against this axis (`lib/topXCurves.ts`). */
  own?: boolean;
  /** Ticks at decades, 2 and 5 (`lib/axisTopLog.ts`) instead of evenly spaced nice numbers; the values stay positive. */
  log?: boolean;
  step?: number;
  digits?: number;
  color?: string;
}

export const MAX_AXIS_BREAKS = 4;
export interface BreakRow { at: number; gap?: number; share?: number; step?: number }
export interface BreakLook { one?: boolean; rows?: BreakRow[] }
/** Longest tick-label prefix / suffix. */
export const MAX_AFFIX = 12;
/** An affix as drawn: backslashes dropped (export would read one before a "$" as mathtext), at most
 *  MAX_AFFIX characters, cut on whole characters (a surrogate pair is never split). */
export const cleanAffix = (v: unknown): string => (typeof v === "string" ? Array.from(v.replace(/\\/g, "")).slice(0, MAX_AFFIX).join("") : "");

/** `raw` as a valid break list -- finite `[lo, hi]` pairs with `lo < hi`,
 *  sorted and non-overlapping, at most `MAX_AXIS_BREAKS` -- or `undefined`
 *  when nothing valid is left. An invalid entry is dropped, never repaired. */
export function normalizeBreaks(raw: unknown): [number, number][] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const pairs = raw
    .filter((b): b is [number, number] => Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[0] < b[1])
    .map(([lo, hi]) => [lo, hi] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const b of pairs) if (out.length < MAX_AXIS_BREAKS && (out.length === 0 || b[0] >= out[out.length - 1][1])) out.push(b);
  return out.length ? out : undefined;
}

/** `fmt` without its axis line / tick / opposite-side look: small-multiples and X-break panels, where the export draws none. */
export const withoutLines = (fmt: AxisFormat): AxisFormat => {
  const { lines: _l, ...rest } = fmt;
  void _l;
  return fmt.lines ? rest : fmt;
};

/** A grid look's valid keys: `minor` = "" for the major lines, "minor" for the minor ones. */
function gridLook(color: unknown, dash: unknown, width: unknown, minor: "" | "minor"): Record<string, unknown> {
  const k = (n: string): string => (minor ? minor + n[0].toUpperCase() + n.slice(1) : n);
  return {
    ...(typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? { [k("color")]: color } : {}),
    ...(typeof dash === "string" && GRID_DASHES.split(" ").includes(dash) ? { [k("dash")]: dash } : {}),
    ...(typeof width === "number" && width > 0 && width <= 8 ? { [k("width")]: width } : {}),
  };
}

/** `fmt` with only its VALID Axis-dialog extras kept -- a file/template
 *  value is untrusted, and the renderer and export assume these shapes. */
export function sanitizeAxisExtras(fmt: AxisFormat): AxisFormat {
  const { mode, digits, divide, minor, ticks, size, base, rotate, offset, prefix, suffix } = fmt;
  const breaks = normalizeBreaks(fmt.breaks);
  const custom = normalizeCustomTicks(fmt.custom);
  const pos = (v: unknown, max: number): v is number => typeof v === "number" && v > 0 && v <= max;
  const g = fmt.grid as Partial<AxisGrid> | undefined;
  const t = fmt.top as Partial<TopAxis> | undefined;
  const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  return {
    mode,
    digits,
    ...(pos(divide, Infinity) ? { divide } : {}),
    ...(pos(divide, Infinity) && fmt.divideMark === false ? { divideMark: false } : {}),
    ...(Number.isInteger(minor) && pos(minor, 20) ? { minor } : {}),
    ...(ticks === "in" || ticks === "out" || ticks === "both" ? { ticks } : {}),
    ...(pos(size, 72) ? { size } : {}),
    ...(base === "e" || base === "2" ? { base } : {}),
    ...(/^(fraction|percent|probit|logit)$/.test(fmt.prob ?? "") ? { prob: fmt.prob } : {}),
    ...(mode === "fixed" && { ...(fmt.thousands === true && { thousands: true }), ...(fmt.percent === true && { percent: true }), ...(typeof fmt.pattern === "string" && fmt.pattern.length <= 40 && { pattern: fmt.pattern }) }),
    ...(cleanAffix(prefix) ? { prefix: cleanAffix(prefix) } : {}),
    ...(cleanAffix(suffix) ? { suffix: cleanAffix(suffix) } : {}),
    ...(custom ? { custom } : {}),
    ...(fin(fmt.cross) ? { cross: fmt.cross } : {}),
    ...(breaks ? { breaks } : {}),
    ...(fmt.breakLook && typeof fmt.breakLook === "object" ? { breakLook: fmt.breakLook } : {}),
    ...(fin(fmt.recipOffset) ? { recipOffset: fmt.recipOffset } : {}),
    ...(fmt.category === true && { category: true }),
    ...(typeof fmt.labelFrom === "string" && fmt.labelFrom && fmt.labelFrom.length <= 100 && { labelFrom: fmt.labelFrom }),
    ...(fmt.reverse === true ? { reverse: true } : {}),
    ...(fmt.equal === true ? { equal: true } : {}),
    ...(fmt.includeZero === false ? { includeZero: false as const } : {}),
    ...(fin(fmt.anchor) ? { anchor: fmt.anchor } : {}),
    ...(fin(rotate) && rotate !== 0 && Math.abs(rotate) <= 90 ? { rotate } : {}),
    ...(pos(offset, 72) ? { offset } : {}),
    ...(g && typeof g === "object" ? { grid: {
      major: g.major === true,
      minor: g.minor === true,
      ...gridLook(g.color, g.dash, g.width, ""),
      ...gridLook(g.minorColor, g.minorDash, g.minorWidth, "minor"),
    } } : {}),
    ...(fmt.lines && typeof fmt.lines === "object" ? { lines: fmt.lines } : {}), // validated where it is read (lib/axisLines.ts)
    ...(t && (t.kind === "reciprocal" || t.kind === "dspacing" || t.kind === "linear" || t.kind === "expr") ? { top: {
      kind: t.kind,
      ...(t.kind === "expr" && typeof t.expr === "string" && t.expr.trim() ? { expr: t.expr.slice(0, 200) } : {}),
      ...(fin(t.factor) && t.factor !== 0 ? { factor: t.factor } : {}),
      ...(fin(t.shift) ? { shift: t.shift } : {}),
      ...(t.kind === "linear" && fin(t.rangeFrom) && fin(t.rangeTo) && t.rangeFrom !== t.rangeTo ? { rangeFrom: t.rangeFrom, rangeTo: t.rangeTo } : {}),
      ...(pos(t.wavelength, 100) ? { wavelength: t.wavelength } : {}),
      ...(typeof t.title === "string" && t.title ? { title: t.title.slice(0, 200) } : {}),
      ...(t.kind === "linear" && t.own === true ? { own: true } : {}),
      ...(t.log === true ? { log: true } : {}),
      ...(pos(t.step, Infinity) ? { step: t.step } : {}),
      ...(Number.isInteger(t.digits) && pos(t.digits === 0 ? 1 : t.digits, 12) ? { digits: t.digits } : {}),
      ...(typeof t.color === "string" && /^#[0-9a-f]{6}$/i.test(t.color) ? { color: t.color.toLowerCase() } : {}),
    } } : {}),
  };
}

/** True when `fmt` carries any Axis-dialog extra (figures-audit #6). */
export function hasAxisExtras(fmt: AxisFormat | null | undefined): boolean {
  return !!fmt && (fmt.divide !== undefined || !!fmt.minor || fmt.ticks !== undefined || fmt.size !== undefined || fmt.base !== undefined || !!fmt.breaks?.length || !!fmt.breakLook
    || !!fmt.reverse || !!fmt.equal || fmt.includeZero === false || fmt.anchor !== undefined || !!fmt.rotate || !!fmt.offset || !!fmt.grid || !!fmt.top || !!fmt.prob || !!fmt.custom || fmt.cross !== undefined || !!fmt.prefix || !!fmt.suffix || !!fmt.lines || !!(fmt.thousands || fmt.percent || fmt.pattern) || fmt.recipOffset !== undefined || !!fmt.labelFrom);
}

/** MAIN #24: an export request's `x_fmt`/`y_fmt` wire field — `undefined`
 *  for `auto` (the default; omitting it keeps requests lean and matches
 *  every caller that predates this field) or the format itself for an
 *  explicit fixed/sci/eng override, mirroring `tickFormatter`'s own
 *  `auto` short-circuit. */
export function axisFmtParam(fmt: AxisFormat): AxisFormat | undefined {
  // An "auto" format still travels when it carries an Axis-dialog extra
  // (#6), or the export would silently drop what the screen draws.
  return fmt.mode === "auto" && !hasAxisExtras(fmt) ? undefined : fmt;
}

/** The X format a plot actually draws with: `auto` on an X column the parser
 *  recognised as timestamps (`metadata.time_is_datetime`) reads as calendar
 *  date + time, as Origin shows a date column, instead of raw epoch seconds
 *  (worksheet audit #7). Any explicit mode is kept. The export applies the
 *  same rule server-side (`calc/figure_ticks.date_aware_x_fmt`), so the
 *  screen and the PDF agree without either sending the other anything. */
export function dateAwareXFmt(fmt: AxisFormat | undefined, xIsDate: boolean | "clock" | "date" | undefined): AxisFormat | undefined {
  if (!xIsDate || (fmt && fmt.mode !== "auto")) return fmt;
  // A time-of-day X (`metadata.time_is_clock`) reads as a clock, never a date.
  return { ...(fmt ?? { digits: 2 }), mode: xIsDate === true ? "datetime" : xIsDate };
}

// `inheritedAxisFormat` lives in ./axisFormatInherit.ts: only lazy modules apply it.
export * from "./axisFormatInherit";
