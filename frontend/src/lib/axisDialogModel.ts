// The Axis dialog's model (figures-audit #6): read one axis' settings out
// of the live view into a flat, editable draft, and turn an edited draft
// back into ONE view patch. Pure, so the round trip is unit-testable.
//
// Where each field lives -- nothing here is a new store field:
//   scale            xScale / yScale / y2Scale ("ln" = log + fmt.base "e")
//   from / to        xLim / yLim (half-open allowed) / y2Lim (both or none)
//   increment        xStep / yStep / y2Step (major tick step)
//   format, digits   xFmt / yFmt / y2Fmt (the existing tick-label format)
//   minor, ticks,    the same AxisFormat's figures-audit #6 extras
//   divide, size,    (prefix / suffix: text around each numeric tick label)
//   prefix, suffix
//   breakRows        the same AxisFormat's `breaks` + `breakLook` (lib/axisBreakDraft.ts);
//                    breakOne: X breaks as one axis
//   titleSize        axisLabelStyles[axis].size (the axis title font, stored in px,
//                    shown in pt like the tick-label size -- UX-Q)
//   reverse          xReversed (X) / the AxisFormat's `reverse` (Y, Y2)
//   grid*, rotate,   the same AxisFormat's gap-audit-2 #5 fields
//   offset, top*     (lib/axisStyleExtras.ts, calc/axis_style.py)
//   scale log2 /     gap audit 4 G17: log + fmt.base "2"; linear + fmt.prob
//   probit*          ("fraction" / "percent") (lib/axisScales.ts)
//   tickAt/Labels    the same AxisFormat's `custom` ticks
//   cross            the same AxisFormat's `cross` (axis position at)

import { recipDraft, recipErrors, recipFmt, type RecipDraft } from "./axisRecipDraft";
import { numLookDraft, numLookErrors, numLookFmt, type NumLookDraft } from "./axisNumberLook";
import type { AxisId } from "../store/figureDialogs";
import type { PlotView } from "./plotview";
import { breakFmtOf, breakRowsErrors, breakRowsOf, emptyBreakRow, hasBreakRows, type BreakRowDraft } from "./axisBreakDraft";
import { inheritedAxisFormat, MAX_CUSTOM_TICKS, type AxisGrid, type GridDash, type TopAxis } from "./axisFormat";
import { cleanAffix } from "./axisFormatRead";
import { directionOf, gridExtrasOf, linesDraft, linesErrors, linesOf, type LinesDraft } from "./axisLinesModel";
import { anchorProblem } from "./axisAnchorTicks";
import { topAxisProblem, topRangeProblem } from "./axisTop";
import { canonicalFunctions } from "./formulaCanonical";
import { typedFormulaProblem } from "./formulaExcel";
import { topRangeFit } from "./axisTopDraft";
import { drawableOn, inProbDomain } from "./axisScales";
import { hasSpans, RICH_MAX, richFor, stripSpans } from "./richSpans";
import { labelFor, lookOf, titleHidden, withLook } from "./titleLook";
import { BLANK_TITLE } from "./sharedAxisTitle";
import type { AxisFormat, AxisScale, TickMode } from "./types";

/** "plot" = follow the plot-wide grid switch (no per-axis grid). */
export type GridLines = "plot" | "none" | "major" | "minor" | "both";
export type TopKind = "none" | TopAxis["kind"];

export type AxisScaleChoice = AxisScale | "ln" | "log2" | "probit" | "probitPct" | "probitZ" | "logit" | "offsetRecip" | "category";

export interface AxisDraft extends LinesDraft, NumLookDraft, RecipDraft {
  /** The Auto button of an imported statistics page (`lib/statPageAxes.autoRangePatch`): applied with From and To blank, it drops the range the page seeds. */
  autoRange?: boolean;
  scale: AxisScaleChoice;
  from: string;
  to: string;
  increment: string;
  mode: TickMode;
  digits: string;
  minor: string;
  /** The Direction field; "none" is stored in `lines.major.dir` (item 54). */
  ticks: "out" | "in" | "both" | "none";
  divide: string;
  /** Text before / after every numeric tick label ("$", " K", "%"). */
  prefix: string;
  suffix: string;
  size: string;
  titleSize: string;
  /** The break table (`lib/axisBreakDraft.ts`): one row per break; all blank = no break. */
  breakRows: BreakRowDraft[];
  /** X only: break as ONE axis with a gap (not the side-by-side panels). */
  breakOne: boolean;
  reverse: boolean;
  /** Y only: one X unit as long as one Y unit (`AxisFormat.equal`). */
  equal: boolean;
  /** Y / Y2: an axis with bars brings zero into its automatic range (`AxisFormat.includeZero`; true = the default, only false is stored). */
  includeZero: boolean;
  gridLines: GridLines;
  /** `#rrggbb`, or blank for the theme's grid colour. */
  gridColor: string;
  gridDash: GridDash;
  /** X only: tick-label rotation, degrees counter-clockwise. */
  rotate: string;
  offset: string;
  /** X only: the top axis. */
  topKind: TopKind;
  topFactor: string;
  /** `expr` kind: f(x) of the bottom axis. */
  topExpr: string;
  topShift: string;
  topWavelength: string;
  topTitle: string;
  /** The top axis' tick step and label decimals (blank = automatic) and its colour (blank = the axis colour). */
  topStep: string;
  /** Linear top axis only: curves flagged `topX` are drawn against it (lib/topXCurves.ts). */
  topOwn: boolean;
  /** Log ticks (decades, 2, 5; lib/axisTopLog.ts), and a typed range of the top axis: solved into factor and shift when the bottom limits are typed, else saved as `from` / `to` (lib/axisTopDraft.ts). */
  topLog: boolean;
  topFrom: string;
  topTo: string;
  topDigits: string;
  topColor: string;
  /** G17: custom major positions and labels, comma-separated (blank = auto). */
  tickAt: string;
  tickLabels: string;
  /** G17: the value on the OTHER axis this axis crosses at (blank = frame). */
  cross: string;
  /** Plan item 24: anchored majors, `anchor + k * step` (blank = off; linear axes only). */
  anchor: string;
  /** The axis title SOURCE (`xAxisLabel` / `yAxisLabel` / `y2AxisLabel`, with its span tags when the title has colour, size, font or
   *  underline runs: `TitleLook.rich`); blank = auto. The plain text is the source without its tags. */
  title: string;
  /** "Show title" (`TitleLook.hide` + the old single-space mark in the label); a lone space typed as the title unticks it. */
  titleShow: boolean;
  /** The title's font family ("" = the plot's), bold, italic, colour (#rrggbb, "" = the axis ink) and angle in degrees (blank = the axis' own). */
  titleFamily: string;
  titleBold: boolean;
  titleItalic: boolean;
  titleColor: string;
  titleRotate: string;
  /** X only: the top axis title's font family, bold and italic (`axisLabelStyles.top`). */
  topFamily: string;
  topBold: boolean;
  topItalic: boolean;
  /** X only: the top axis title's colour (#rrggbb, "" = the axis' own) and angle in degrees (blank = flat). */
  topTitleColor: string;
  topTitleRotate: string;
  /** Y2 only: no scale of its own, it follows Y (`y2Scale` null). */
  sameAsY: boolean;
  /** Y2 only: no tick format of its own, it follows Y (`y2Fmt` null). */
  inheritFmt: boolean;
}

export type AxisView = Pick<
  PlotView,
  | "xScale" | "yScale" | "y2Scale" | "xLim" | "yLim" | "y2Lim" | "xStep" | "yStep" | "y2Step"
  | "xFmt" | "yFmt" | "y2Fmt" | "axisLabelStyles" | "xReversed"
> &
  Partial<Pick<PlotView, "xAxisLabel" | "yAxisLabel" | "y2AxisLabel">>;

const titleOf = (view: AxisView, axis: AxisId): string => (axis === "x" ? view.xAxisLabel : axis === "y" ? view.yAxisLabel : view.y2AxisLabel) ?? "";

const round2 = (v: number): number => Math.round(v * 1e2) / 1e2;
const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;
/** The title size is stored in px but edited in pt (the tick-label "Label
 *  size" is pt), shown to 2 decimals. An UNTOUCHED field keeps the stored px
 *  exactly (axisPatch compares the draft with this display string); an edited
 *  one converts pt x 4/3. */
const pxToPtStr = (px: number | null | undefined): string => (px == null || !Number.isFinite(px) ? "" : String(round2((px * 72) / 96)));
/** A number as the popup shows it: the shortest text that reads back as the same number to 12 digits (an import's 0.15500000000000003 is 0.155). */
const str = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? "" : String(Number(v.toPrecision(12))));

function parts(view: AxisView, axis: AxisId): { scale: AxisScale; lim: readonly (number | null)[] | null; step: number | null; fmt: AxisFormat } {
  if (axis === "x") return { scale: view.xScale, lim: view.xLim, step: view.xStep, fmt: view.xFmt };
  if (axis === "y") return { scale: view.yScale, lim: view.yLim, step: view.yStep, fmt: view.yFmt };
  return { scale: view.y2Scale ?? view.yScale, lim: view.y2Lim, step: view.y2Step, fmt: view.y2Fmt ?? inheritedAxisFormat(view.yFmt) };
}

function scaleChoice(scale: AxisScale, fmt: AxisFormat): AxisScaleChoice {
  if (scale === "linear" && fmt.recipOffset !== undefined) return "offsetRecip";
  if (scale === "linear" && fmt.category) return "category";
  if (scale === "log") return fmt.base === "e" ? "ln" : fmt.base === "2" ? "log2" : "log";
  if (scale === "linear" && fmt.prob) return fmt.prob === "percent" ? "probitPct" : fmt.prob === "probit" ? "probitZ" : fmt.prob === "logit" ? "logit" : "probit";
  return scale;
}

/** How the axis that `axis` would cross draws values (for the crossing's
 *  check): its scale, or "prob:<unit>" for a probability axis. */
export function otherAxisKind(view: AxisView, axis: AxisId): string {
  const { scale, fmt } = parts(view, axis === "x" ? "y" : "x");
  return scale === "linear" && fmt.prob ? `prob:${fmt.prob}` : scale;
}

export function axisDraft(view: AxisView, axis: AxisId): AxisDraft {
  const { scale, lim, step, fmt } = parts(view, axis);
  return {
    scale: scaleChoice(scale, fmt),
    from: str(lim?.[0]),
    to: str(lim?.[1]),
    increment: str(step),
    mode: fmt.mode,
    digits: str(fmt.digits),
    ...numLookDraft(fmt),
    ...recipDraft(fmt),
    minor: str(fmt.minor),
    ticks: directionOf(fmt),
    ...linesDraft(fmt),
    divide: str(fmt.divide),
    prefix: fmt.prefix ?? "",
    suffix: fmt.suffix ?? "",
    size: str(fmt.size),
    titleSize: pxToPtStr(view.axisLabelStyles[axis]?.size),
    breakRows: axis === "x" && !fmt.breakLook?.one ? [emptyBreakRow()] : breakRowsOf(fmt).concat(breakRowsOf(fmt).length ? [] : [emptyBreakRow()]),
    breakOne: axis === "x" && fmt.breakLook?.one === true,
    reverse: axis === "x" ? !!view.xReversed : !!fmt.reverse,
    equal: axis === "y" && !!fmt.equal,
    includeZero: axis === "x" || fmt.includeZero !== false,
    gridLines: !fmt.grid ? "plot" : fmt.grid.major && fmt.grid.minor ? "both" : fmt.grid.major ? "major" : fmt.grid.minor ? "minor" : "none",
    gridColor: fmt.grid?.color ?? "",
    gridDash: fmt.grid?.dash ?? "solid",
    rotate: str(fmt.rotate),
    offset: str(fmt.offset),
    topKind: axis === "x" ? fmt.top?.kind ?? "none" : "none",
    topFactor: str(fmt.top?.factor),
    topExpr: fmt.top?.expr ?? "",
    topShift: str(fmt.top?.shift),
    topWavelength: str(fmt.top?.wavelength),
    topTitle: fmt.top?.title ?? "",
    topStep: str(fmt.top?.step),
    topOwn: fmt.top?.own === true,
    topLog: fmt.top?.log === true,
    topFrom: str(fmt.top?.rangeFrom),
    topTo: str(fmt.top?.rangeTo),
    topDigits: str(fmt.top?.digits),
    topColor: fmt.top?.color ?? "",
    tickAt: fmt.custom?.at.join(", ") ?? "",
    tickLabels: joinLabels(fmt.custom?.labels ?? []),
    cross: str(fmt.cross),
    anchor: str(fmt.anchor),
    title: titleHidden(titleOf(view, axis)) ? "" : (richFor(lookOf(view.axisLabelStyles[axis]).rich, titleOf(view, axis)) ?? titleOf(view, axis)),
    titleShow: !titleHidden(titleOf(view, axis)),
    titleFamily: lookOf(view.axisLabelStyles[axis]).family ?? "",
    titleBold: !!view.axisLabelStyles[axis]?.bold,
    titleItalic: !!view.axisLabelStyles[axis]?.italic,
    titleColor: lookOf(view.axisLabelStyles[axis]).color ?? "",
    titleRotate: str(lookOf(view.axisLabelStyles[axis]).rot),
    topFamily: lookOf(view.axisLabelStyles.top).family ?? "",
    topBold: !!view.axisLabelStyles.top?.bold,
    topItalic: !!view.axisLabelStyles.top?.italic,
    topTitleColor: lookOf(view.axisLabelStyles.top).color ?? "",
    topTitleRotate: str(lookOf(view.axisLabelStyles.top).rot),
    sameAsY: axis === "y2" && view.y2Scale == null,
    inheritFmt: axis === "y2" && view.y2Fmt == null,
  };
}

/** A comma-separated list as entries (blank = none). */
const listOf = (s: string): string[] => (s.trim() === "" ? [] : s.split(",").map((t) => t.trim()));

/** Tick labels as one field: comma-separated, a literal comma (or
 *  backslash) written `\,` (`\\`), so "1,000" survives a reopen. */
export const joinLabels = (labels: readonly string[]): string => labels.map((l) => l.replace(/[\\,]/g, (c) => `\\${c}`)).join(", ");

/** The typed ticks an Apply writes. A list the importer set (`origin`, drawn over the automatic ticks) stays the importer's
 *  while neither field was edited; an edited one is the user's, and replaces every major. */
function customOf(d: { tickAt: string; tickLabels: string }, base: AxisFormat, at: number[], labels: string[]): Pick<AxisFormat, "custom"> {
  const was = base.custom;
  if (was?.origin && d.tickAt === was.at.join(", ") && d.tickLabels === joinLabels(was.labels ?? [])) return { custom: was };
  return at.length ? { custom: { at, ...(labels.some((l) => l !== "") ? { labels } : {}) } } : {};
}

/** `joinLabels`' inverse. */
export function splitLabels(s: string): string[] {
  if (s.trim() === "") return [];
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length) cur += s[++i];
    else if (s[i] === ",") {
      out.push(cur.trim());
      cur = "";
    } else cur += s[i];
  }
  out.push(cur.trim());
  return out;
}

const num = (s: string): number | null => {
  const t = s.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};

/** The probability unit a scale choice stands for, if any. */
export const probOf = (c: AxisScaleChoice): "fraction" | "percent" | "probit" | "logit" | undefined => (c === "probit" ? "fraction" : c === "probitPct" ? "percent" : c === "probitZ" ? "probit" : c === "logit" ? "logit" : undefined);

/** G17's checks: the probability domain, custom ticks, the crossing.
 *  `other` is `otherAxisKind` of the axis being crossed. */
function scaleExtraErrors(d: AxisDraft, axis: AxisId, other: string | undefined, lo: number | null, hi: number | null): string[] {
  const out: string[] = [];
  const prob = probOf(d.scale);
  const span = prob && prob !== "fraction" ? "0 and 100 %" : "0 and 1";
  if (prob && ((lo !== null && !inProbDomain(lo, prob)) || (hi !== null && !inProbDomain(hi, prob)))) out.push(`A probability axis needs limits strictly between ${span}.`);
  if (prob && hasBreakRows(d.breakRows)) out.push("A probability axis cannot have a break.");
  const at = listOf(d.tickAt);
  const labels = splitLabels(d.tickLabels);
  const vals = at.map((t) => (t === "" ? NaN : Number(t)));
  if (vals.some((v) => !Number.isFinite(v))) out.push("Tick positions must be numbers, separated by commas.");
  else if (new Set(vals).size !== vals.length) out.push("Each tick position may appear only once.");
  else if (vals.length > MAX_CUSTOM_TICKS) out.push(`At most ${MAX_CUSTOM_TICKS} tick positions.`);
  else if (prob && vals.some((v) => !inProbDomain(v, prob))) out.push(`Tick positions on a probability axis must be strictly between ${span}.`);
  else if (["log", "ln", "log2", "reciprocal"].includes(d.scale) && vals.some((v) => v <= 0)) out.push("Tick positions on a log, ln, log2 or reciprocal axis must be positive.");
  if (labels.length > at.length && at.length > 0) out.push("There are more tick labels than tick positions.");
  if (d.cross.trim() !== "") {
    const c = num(d.cross);
    const [scale, unit] = (other ?? "linear").split(":");
    const otherFmt: AxisFormat = { mode: "auto", digits: 2, ...(unit === "fraction" || unit === "percent" || unit === "probit" || unit === "logit" ? { prob: unit } : {}) };
    if (c === null) out.push("Cross at must be a number.");
    else if (!drawableOn(c, scale === "prob" ? "linear" : scale, otherFmt)) out.push(`The ${axis === "x" ? "Y" : "X"} axis cannot show ${c} (its scale), so this axis cannot cross there.`);
    if (num(d.offset)) out.push("An axis that crosses the other cannot also be offset.");
    if (num(d.rotate)) out.push(`${axis === "x" ? "An X axis that crosses Y" : "A Y axis that crosses X"} cannot have rotated labels.`);
  }
  return out;
}

/** Validation messages for a draft (empty = valid). `other` is
 *  `otherAxisKind` of the axis the crossing would sit on (absent = linear). */
export function axisDraftErrors(d: AxisDraft, axis: AxisId, other?: string): string[] {
  const out: string[] = [];
  if (d.title.length > RICH_MAX && hasSpans(d.title)) out.push("A title with colour, size, font or underline runs is limited to 600 characters.");
  const bad = (s: string) => s.trim() !== "" && num(s) === null;
  for (const [label, v] of [["From", d.from], ["To", d.to], ["Major increment", d.increment], ["Divide by", d.divide], ["Tick label size", d.size], ["Title size", d.titleSize], ["Title rotation", d.titleRotate], ["Top title rotation", d.topTitleRotate], ["Minor ticks", d.minor], ["Digits", d.digits], ["Rotation", d.rotate], ["Offset", d.offset], ["Top factor", d.topFactor], ["Top shift", d.topShift], ["Top tick step", d.topStep], ["Wavelength", d.topWavelength], ["Anchor", d.anchor]] as const) {
    if (bad(v)) out.push(`${label} must be a number.`);
  }
  const lo = num(d.from);
  const hi = num(d.to);
  if (lo !== null && hi !== null && lo === hi) out.push("From and To must differ.");
  if ((d.scale === "log" || d.scale === "ln" || d.scale === "log2" || d.scale === "reciprocal") && ((lo !== null && lo <= 0) || (hi !== null && hi <= 0))) {
    out.push("A log, ln, log2 or reciprocal axis needs positive limits.");
  }
  out.push(...scaleExtraErrors(d, axis, other, lo, hi), ...numLookErrors(d), ...recipErrors(d, hasBreakRows(d.breakRows)));
  const why0 = d.anchor.trim() !== "" && num(d.anchor) !== null ? anchorProblem(d.scale, d.tickAt.trim() !== "", hasBreakRows(d.breakRows)) : null;
  if (why0) out.push(why0);
  if (axis === "y2" && (lo === null) !== (hi === null)) out.push("The Y2 axis takes both limits or neither.");
  const inc = num(d.increment);
  if (inc !== null && inc <= 0) out.push("Major increment must be positive.");
  const div = num(d.divide);
  if (div !== null && div <= 0) out.push("Divide by must be positive.");
  const minor = num(d.minor);
  if (minor !== null && (!Number.isInteger(minor) || minor < 0 || minor > 20)) out.push("Minor ticks must be a whole number from 0 to 20.");
  if (axis === "x" && d.breakOne && d.topKind !== "none") out.push("A top axis cannot be drawn on an X axis broken as one axis.");
  if (axis !== "x" || d.breakOne) {
    out.push(...breakRowsErrors(d.breakRows));
    if (hasBreakRows(d.breakRows) && d.scale !== "linear" && d.scale !== "offsetRecip" && d.scale !== "category" && !probOf(d.scale)) out.push("An axis break needs a linear scale.");
  }
  if (num(d.titleRotate) !== null && Math.abs(num(d.titleRotate) as number) > 360) out.push("Title rotation must be between -360 and 360 degrees.");
  if (num(d.topTitleRotate) !== null && Math.abs(num(d.topTitleRotate) as number) > 360) out.push("Top title rotation must be between -360 and 360 degrees.");
  if (d.topTitleColor.trim() !== "" && !/^#[0-9a-f]{6}$/i.test(d.topTitleColor.trim())) out.push("Top title color must be #rrggbb, or blank for the axis color.");
  if (d.titleColor.trim() !== "" && !/^#[0-9a-f]{6}$/i.test(d.titleColor.trim())) out.push("Title color must be #rrggbb, or blank for the axis color.");
  const rot = num(d.rotate);
  if (rot !== null && Math.abs(rot) > 90) out.push("Rotation must be between -90 and 90 degrees.");
  const off = num(d.offset);
  if (off !== null && (off < 0 || off > 72)) out.push("Offset must be from 0 to 72 pt.");
  if (d.gridColor.trim() !== "" && !/^#[0-9a-f]{6}$/i.test(d.gridColor.trim())) out.push("Grid color must be #rrggbb, or blank for the theme color.");
  out.push(...linesErrors(d, { crossing: d.cross.trim() !== "", offset: num(d.offset) !== null && num(d.offset) !== 0, top: d.topKind !== "none", x: axis === "x" }));
  const fit = d.topKind === "none" ? null : topRangeFit(topFitOf(d));
  if (typeof fit === "string") out.push(fit);
  else if (fit && d.topKind !== "linear") out.push("A typed top range needs the Linear top axis.");
  const top = topOf(d);
  const why = top && ((top.kind === "expr" ? typedFormulaProblem(d.topExpr) : null) ?? topAxisProblem(top));
  if (why) out.push(why);
  else if (top && axis === "x") {
    const range = topRangeProblem(top, lo, hi);
    if (range) out.push(range);
  }
  if (top && (num(d.topStep) ?? 1) <= 0) out.push("The top axis tick step must be above 0.");
  const digits = num(d.topDigits);
  if (top && digits !== null && !(Number.isInteger(digits) && digits >= 0 && digits <= 12)) out.push("The top axis decimals must be a whole number from 0 to 12.");
  if (top && d.topColor.trim() !== "" && !/^#[0-9a-f]{6}$/i.test(d.topColor.trim())) out.push("The top axis color must be #rrggbb, or blank for the axis color.");
  if (top?.kind === "dspacing" && (num(d.topWavelength) ?? 0) > 100) out.push("Wavelength must be at most 100 Å.");
  return out;
}

function gridOf(d: AxisDraft): AxisGrid | undefined {
  if (d.gridLines === "plot") return undefined;
  const color = d.gridColor.trim().toLowerCase();
  return {
    major: d.gridLines === "major" || d.gridLines === "both",
    minor: d.gridLines === "minor" || d.gridLines === "both",
    ...(color ? { color } : {}),
    ...(d.gridDash !== "solid" ? { dash: d.gridDash } : {}),
    ...gridExtrasOf(d),
  };
}

const topFitOf = (d: AxisDraft) => ({ topFrom: d.topFrom, topTo: d.topTo, from: d.from, to: d.to, scale: d.scale === "linear" ? "linear" : d.scale === "log" || d.scale === "ln" || d.scale === "log2" ? "log" : "other", own: d.topOwn });

function topOf(d: AxisDraft): TopAxis | undefined {
  if (d.topKind === "none") return undefined;
  const factor = num(d.topFactor);
  const shift = num(d.topShift);
  const wavelength = num(d.topWavelength);
  const title = d.topTitle.trim();
  const step = num(d.topStep);
  const digits = num(d.topDigits);
  const color = d.topColor.trim().toLowerCase();
  const fit = d.topKind === "linear" ? topRangeFit(topFitOf(d)) : null;
  const [fitFactor, fitShift] = Array.isArray(fit) ? fit : [null, null]; // a typed range wins over the typed factor and shift
  const kept = fit !== null && typeof fit === "object" && !Array.isArray(fit) ? fit : null; // autoscaled bottom: the range itself is saved
  return {
    kind: d.topKind,
    ...(d.topLog ? { log: true } : {}),
    ...(d.topKind === "linear" && d.topOwn ? { own: true } : {}),
    ...(step !== null && step > 0 ? { step } : {}),
    ...(digits !== null && Number.isInteger(digits) && digits >= 0 && digits <= 12 ? { digits } : {}),
    ...(/^#[0-9a-f]{6}$/.test(color) ? { color } : {}),
    ...(d.topKind === "expr" ? { expr: canonicalFunctions(d.topExpr.trim()) } : {}),
    ...(d.topKind !== "dspacing" && d.topKind !== "expr" && !kept && (fitFactor ?? factor) !== null ? { factor: fitFactor ?? factor! } : {}),
    ...(d.topKind === "linear" && !kept && (fitShift ?? shift) !== null ? { shift: fitShift ?? shift! } : {}),
    ...(kept ? { rangeFrom: kept.from, rangeTo: kept.to } : {}),
    ...(d.topKind === "dspacing" && wavelength !== null ? { wavelength } : {}),
    ...(title ? { title } : {}),
  };
}

/** The view patch an edited, VALID draft commits. */
export function axisPatch(view: AxisView, axis: AxisId, d: AxisDraft): Partial<PlotView> {
  const base = parts(view, axis).fmt;
  const div = num(d.divide);
  const minor = num(d.minor);
  const size = num(d.size);
  // The table edits every break. An X axis that is not drawn as one axis keeps the breaks a file carried, as before.
  const brk = axis === "x" && !d.breakOne ? { ...(base.breaks ? { breaks: base.breaks } : {}) } : breakFmtOf(d.breakRows, axis === "x");
  const breaks = brk.breaks;
  const prob = probOf(d.scale);
  const at = listOf(d.tickAt).map(Number);
  const labels = splitLabels(d.tickLabels);
  const cross = num(d.cross);
  const fmt: AxisFormat = {
    mode: d.mode,
    digits: num(d.digits) ?? base.digits,
    ...numLookFmt(d),
    ...recipFmt(d),
    ...(d.scale === "category" ? { category: true as const } : {}),
    // An Origin "Divide by" draws no "×factor" mark (divideMark: false); it
    // stays Origin's while the factor is untouched, a new factor is the user's.
    ...(div !== null && div !== 1 ? { divide: div, ...(base.divideMark === false && base.divide === div ? { divideMark: false } : {}) } : {}),
    ...(cleanAffix(d.prefix) ? { prefix: cleanAffix(d.prefix) } : {}),
    ...(cleanAffix(d.suffix) ? { suffix: cleanAffix(d.suffix) } : {}),
    ...(minor ? { minor } : {}),
    ...(d.ticks === "in" || d.ticks === "both" ? { ticks: d.ticks } : {}),
    ...(linesOf(d, d.ticks, at.filter(Number.isFinite)) ? { lines: linesOf(d, d.ticks, at.filter(Number.isFinite)) } : {}),
    ...(size !== null ? { size } : {}),
    ...(d.scale === "ln" ? { base: "e" as const } : d.scale === "log2" ? { base: "2" as const } : {}),
    ...(prob ? { prob } : {}),
    ...customOf(d, base, at, labels),
    ...(cross !== null ? { cross } : {}),
    ...(num(d.anchor) !== null ? { anchor: num(d.anchor) as number } : {}),
    ...(breaks ? { breaks } : {}),
    ...(brk.breakLook ? { breakLook: brk.breakLook } : {}),
    ...(axis !== "x" && d.reverse ? { reverse: true } : {}),
    ...(axis === "y" && d.equal ? { equal: true } : {}),
    ...(axis !== "x" && !d.includeZero ? { includeZero: false as const } : {}),
    ...(num(d.rotate) ? { rotate: num(d.rotate) as number } : {}), // any axis (item 54, P24)
    ...(num(d.offset) ? { offset: num(d.offset) as number } : {}),
    ...(gridOf(d) ? { grid: gridOf(d) } : {}),
    ...(axis === "x" && topOf(d) ? { top: topOf(d) } : {}),
  };
  const scale: AxisScale = d.scale === "ln" || d.scale === "log2" ? "log" : prob || d.scale === "offsetRecip" || d.scale === "category" ? "linear" : (d.scale as AxisScale);
  const lo = num(d.from);
  const hi = num(d.to);
  const step = num(d.increment);
  const titleSize = num(d.titleSize);
  const styles = { ...view.axisLabelStyles };
  const { size: _old, ...restStyle } = styles[axis] ?? {};
  void _old;
  // No title size and nothing else: drop the axis' entry rather than store
  // an empty `{}` (a "style" that differs from the default by structure only).
  const untouched = d.titleSize === pxToPtStr(_old);
  const titlePx = titleSize === null ? null : untouched && _old != null ? _old : round4((titleSize * 96) / 72);
  // A lone space typed as the title is the hidden mark: it is the same as unticking Show title (one rule, both ways).
  const show = d.titleShow && d.title !== BLANK_TITLE;
  const plainTitle = stripSpans(d.title); // the plain key never holds span tags (release v0.46.0 would print them)
  const rich = show && hasSpans(d.title) ? d.title : undefined;
  const { bold: _b, italic: _i, ...plain } = restStyle;
  void _b; void _i;
  const nextStyle = withLook(
    { ...plain, ...(titlePx !== null ? { size: titlePx } : {}), ...(d.titleBold ? { bold: true } : {}), ...(d.titleItalic ? { italic: true } : {}), look: styles[axis]?.look },
    { rich, family: d.titleFamily.trim() || undefined, color: d.titleColor.trim() ? d.titleColor.trim().toLowerCase() : undefined, rot: num(d.titleRotate) ?? undefined, hide: show ? undefined : true },
    axis,
  );
  if (nextStyle) styles[axis] = nextStyle;
  else delete styles[axis];
  if (axis === "x") {
    const top = withLook({ ...(d.topBold ? { bold: true } : {}), ...(d.topItalic ? { italic: true } : {}), look: styles.top?.look }, { family: d.topFamily.trim() || undefined, color: d.topTitleColor.trim() ? d.topTitleColor.trim().toLowerCase() : undefined, rot: num(d.topTitleRotate) ?? undefined }, "top");
    if (top) styles.top = top;
    else delete styles.top;
  }
  const lim = lo === null && hi === null ? null : ([lo, hi] as [number | null, number | null]);
  // The title text is written only when edited, so an untouched title is never rewritten.
  const text = labelFor(plainTitle, show);
  const label = text !== titleOf(view, axis);
  if (axis === "x") return { xScale: scale, xLim: lim, xStep: step, xFmt: fmt, axisLabelStyles: styles, xReversed: d.reverse, ...(label ? { xAxisLabel: text } : {}) };
  if (axis === "y") return { yScale: scale, yLim: lim, yStep: step, yFmt: fmt, axisLabelStyles: styles, ...(label ? { yAxisLabel: text } : {}) };
  return {
    y2Scale: d.sameAsY ? null : scale,
    y2Lim: lo !== null && hi !== null ? [lo, hi] : null,
    y2Step: step,
    y2Fmt: d.inheritFmt ? null : fmt,
    axisLabelStyles: styles,
    ...(label ? { y2AxisLabel: text } : {}),
  };
}
