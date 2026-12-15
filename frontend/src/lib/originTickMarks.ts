// Origin's tick MARKS (Axis dialog > Tick Labels' sibling, "Major / Minor Ticks" Style: In, Out, None) on an imported
// graph (F-1067). The backend decodes the axes whose style is not Origin's default (both out) as `tick_marks`
// (`io/origin_project/tick_marks.py`, read from `.opj`; `layer.x|y.ticks` 898 of 898 axes equal); they go through the
// axis popup's existing `lines.major.dir` / `lines.minor.dir` (`lib/axisLines.ts`), which the canvas
// (`axisLinesDraw.ts`) and the export (`calc/axis_lines.py`) both read, so nothing new is drawn or exported separately.
// The minor count (F-1111) and the opposite side (F-1110) go through `AxisFormat.minor` and `lines.opposite`.
//
// Applying a page is a whole-view command: an axis whose style is Origin's default loses the direction an earlier
// applied page set, so a page applied after an "in" one does not inherit its inward ticks.

import type { AxisFormat } from "./axisFormat";
import type { AxisLines, TickDir } from "./axisLines";
import type { OriginFigure } from "./types";

/** One axis' tick directions. */
export interface TickMarks {
  major: TickDir;
  minor: TickDir;
}

/** What a layer says about one axis' ticks: the directions (absent = Origin's default look), the minor tick count between
 *  majors of a linear axis that draws minors (F-1111) and whether the opposite side (top of X, right of Y) is shown with
 *  ticks (F-1110). */
export interface AxisTicks extends Partial<TickMarks> {
  count?: number;
  /** The opposite side is shown (its line), with ticks (the primary axis' look) or without. */
  opposite?: { ticks: boolean };
}

/** The axes of the plot whose ticks are not the default. */
export interface AxisTickMarks {
  x?: AxisTicks;
  y?: AxisTicks;
  y2?: AxisTicks;
}

type Axis = "x" | "y";
type Wire = Partial<Record<Axis, TickMarks>>;
type Sides = Partial<Record<Axis, { ticks?: boolean }>>;
type Counts = Partial<Record<Axis, number>>;
type Carrier = OriginFigure & { tick_marks?: Wire; tick_sides?: Sides; minor_ticks?: Counts };

/** One axis of a layer: its directions, minor count and opposite side, or undefined when it says nothing. */
function axisTicks(fig: OriginFigure, axis: Axis): AxisTicks | undefined {
  const w = fig as Carrier;
  const marks = w.tick_marks?.[axis];
  const count = w.minor_ticks?.[axis];
  const side = w.tick_sides?.[axis];
  if (!marks && count === undefined && !side) return undefined;
  return { ...marks, ...(count !== undefined ? { count } : {}), ...(side ? { opposite: { ticks: side.ticks === true } } : {}) };
}

/** The ticks of a layer, or of a double-Y pair (`upper` is the layer whose Y is the plot's right axis). */
export function figureTickMarks(main: OriginFigure, upper?: OriginFigure | null): AxisTickMarks {
  const marks: AxisTickMarks = {};
  const x = axisTicks(main, "x");
  const y = axisTicks(main, "y");
  if (x) marks.x = x;
  if (y) marks.y = y;
  const right = upper ? axisTicks(upper, "y") : undefined;
  if (right) marks.y2 = right;
  return marks;
}

/** `fmt` with Origin's tick directions (or, with none given, without the ones an earlier Origin page set). */
function withDirs(fmt: AxisFormat, marks: TickMarks | undefined): AxisFormat {
  const lines: AxisLines | undefined = fmt.lines;
  if (marks) {
    const { dir: _minor, ...minorLook } = lines?.minor ?? {};
    const minor = marks.minor === marks.major ? minorLook : { ...minorLook, dir: marks.minor }; // "same" = the major direction
    const { minor: _old, ...rest } = lines ?? {};
    return { ...fmt, lines: { ...rest, major: { ...lines?.major, dir: marks.major }, ...(Object.keys(minor).length ? { minor } : {}) } };
  }
  if (!lines?.major?.dir && !lines?.minor?.dir) return fmt;
  const { dir: _major, ...major } = lines.major ?? {};
  const { dir: _minor, ...minor } = lines.minor ?? {};
  const { major: _m1, minor: _m2, ...rest } = lines;
  const next: AxisLines = { ...rest, ...(Object.keys(major).length ? { major } : {}), ...(Object.keys(minor).length ? { minor } : {}) };
  const { lines: _lines, ...fmtRest } = fmt;
  return Object.keys(next).length ? { ...fmtRest, lines: next } : fmtRest;
}

/** `fmt` with the minor tick count Origin draws (F-1111); a page that draws none removes an earlier page's. */
function withMinorCount(fmt: AxisFormat, count: number | undefined): AxisFormat {
  if (count !== undefined) return fmt.minor === count ? fmt : { ...fmt, minor: count };
  if (fmt.minor === undefined) return fmt;
  const { minor: _minor, ...rest } = fmt;
  return rest;
}

/** `fmt` with the opposite side's line and ticks (F-1110); a page without them removes an earlier page's, keeping its labels. */
function withOpposite(fmt: AxisFormat, side: { ticks: boolean } | undefined): AxisFormat {
  const lines = fmt.lines;
  if (side) return { ...fmt, lines: { ...lines, opposite: { ...lines?.opposite, line: true, ticks: side.ticks } } };
  const opp = lines?.opposite;
  if (!opp || (opp.line === undefined && opp.ticks === undefined)) return fmt;
  const { line: _line, ticks: _ticks, ...kept } = opp;
  const { opposite: _old, ...rest } = lines;
  const next: AxisLines = { ...rest, ...(Object.keys(kept).length ? { opposite: kept } : {}) };
  const { lines: _lines, ...fmtRest } = fmt;
  return Object.keys(next).length ? { ...fmtRest, lines: next } : fmtRest;
}

/** `fmt` with everything a layer says about an axis' ticks: directions (F-1067), minor count (F-1111), opposite side (F-1110). */
export function originTicksFmt(fmt: AxisFormat, ticks: AxisTicks | undefined): AxisFormat {
  const dirs = ticks?.major && ticks.minor ? { major: ticks.major, minor: ticks.minor } : undefined;
  return withOpposite(withMinorCount(withDirs(fmt, dirs), ticks?.count), ticks?.opposite);
}
