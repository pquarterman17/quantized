// Origin's tick MARKS (Axis dialog > Tick Labels' sibling, "Major / Minor Ticks" Style: In, Out, None) on an imported
// graph (F-1067). The backend decodes the axes whose style is not Origin's default (both out) as `tick_marks`
// (`io/origin_project/tick_marks.py`, read from `.opj`; `layer.x|y.ticks` 898 of 898 axes equal); they go through the
// axis popup's existing `lines.major.dir` / `lines.minor.dir` (`lib/axisLines.ts`), which the canvas
// (`axisLinesDraw.ts`) and the export (`calc/axis_lines.py`) both read, so nothing new is drawn or exported separately.
// The opposite side (top / right) is not drawn by this app, so it is not read.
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

/** The axes of the plot whose tick marks are not the default. */
export interface AxisTickMarks {
  x?: TickMarks;
  y?: TickMarks;
  y2?: TickMarks;
}

type Wire = Partial<Record<"x" | "y", TickMarks>>;
const wire = (fig: OriginFigure): Wire => (fig as OriginFigure & { tick_marks?: Wire }).tick_marks ?? {};

/** The marks of a layer, or of a double-Y pair (`upper` is the layer whose Y is the plot's right axis). */
export function figureTickMarks(main: OriginFigure, upper?: OriginFigure | null): AxisTickMarks {
  const own = wire(main);
  const marks: AxisTickMarks = {};
  if (own.x) marks.x = own.x;
  if (own.y) marks.y = own.y;
  const right = upper ? wire(upper).y : undefined;
  if (right) marks.y2 = right;
  return marks;
}

/** `fmt` with Origin's tick directions (or, with none given, without the ones an earlier Origin page set). */
export function originTicksFmt(fmt: AxisFormat, marks: TickMarks | undefined): AxisFormat {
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
