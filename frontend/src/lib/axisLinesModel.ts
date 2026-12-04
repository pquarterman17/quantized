// The axis popup's "Line & ticks" draft (plan item 54): the editable strings and switches of `AxisFormat.lines` and of
// the grid's newer keys, and the way back to the format. Split out of `axisDialogModel.ts` (one idea per module).
//
// Where each field lives:
//   lineShow / lineWidth / lineColor      lines.line      ("default" leaves the axis line as it is: the canvas draws none)
//   ticks (the existing Direction field)  AxisFormat.ticks for in / both, lines.major.dir for "none"
//   majorLen / majorWidth                 lines.major
//   minorDir / minorLen / minorWidth      lines.minor     ("same" = the major direction)
//   oppLine / oppTicks / oppLabels        lines.opposite  (unticked = unset)
//   gridWidth, gridMinor*                 AxisGrid.width, minorColor, minorWidth, minorDash

import type { AxisFormat, GridDash } from "./axisFormat";
import { cleanLines, MAX_LINE_PT, MAX_TICK_PT, MAX_TICK_WIDTH_PT, type AxisLines, type TickDir } from "./axisLines";

export interface LinesDraft {
  lineShow: "default" | "show" | "hide";
  lineWidth: string;
  lineColor: string;
  majorLen: string;
  majorWidth: string;
  minorDir: "same" | TickDir;
  minorLen: string;
  minorWidth: string;
  oppLine: boolean;
  oppTicks: boolean;
  oppLabels: boolean;
  gridWidth: string;
  gridMinorColor: string;
  gridMinorWidth: string;
  gridMinorDash: "same" | GridDash;
}

const str = (v: number | undefined): string => (v === undefined ? "" : String(v));
const num = (s: string): number | null => {
  const t = s.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const HEX = /^#[0-9a-f]{6}$/i;

/** The draft of `fmt`'s lines and newer grid keys. */
export function linesDraft(fmt: AxisFormat): LinesDraft {
  const l = cleanLines(fmt.lines);
  return {
    lineShow: l?.line?.show === undefined ? "default" : l.line.show ? "show" : "hide",
    lineWidth: str(l?.line?.width),
    lineColor: l?.line?.color ?? "",
    majorLen: str(l?.major?.length),
    majorWidth: str(l?.major?.width),
    minorDir: l?.minor?.dir ?? "same",
    minorLen: str(l?.minor?.length),
    minorWidth: str(l?.minor?.width),
    oppLine: !!l?.opposite?.line,
    oppTicks: !!l?.opposite?.ticks,
    oppLabels: !!l?.opposite?.labels,
    gridWidth: str(fmt.grid?.width),
    gridMinorColor: fmt.grid?.minorColor ?? "",
    gridMinorWidth: str(fmt.grid?.minorWidth),
    gridMinorDash: fmt.grid?.minorDash ?? "same",
  };
}

/** The Direction field as stored: the effective major direction (lines wins over the older `ticks`). */
export const directionOf = (fmt: AxisFormat): TickDir => cleanLines(fmt.lines)?.major?.dir ?? fmt.ticks ?? "out";

/** `lines` for a draft whose Direction field reads `dir`, or undefined when it holds nothing. */
export function linesOf(d: LinesDraft, dir: TickDir): AxisLines | undefined {
  const width = num(d.lineWidth);
  const color = d.lineColor.trim().toLowerCase();
  const out: AxisLines = {};
  const line = {
    ...(d.lineShow !== "default" ? { show: d.lineShow === "show" } : {}),
    ...(width !== null ? { width } : {}),
    ...(HEX.test(color) ? { color } : {}),
  };
  if (Object.keys(line).length) out.line = line;
  const tick = (len: string, w: string, dirValue?: TickDir) => {
    const length = num(len);
    const width2 = num(w);
    return { ...(dirValue ? { dir: dirValue } : {}), ...(length !== null ? { length } : {}), ...(width2 !== null ? { width: width2 } : {}) };
  };
  const major = tick(d.majorLen, d.majorWidth, dir === "none" ? "none" : undefined);
  const minor = tick(d.minorLen, d.minorWidth, d.minorDir === "same" ? undefined : d.minorDir);
  if (Object.keys(major).length) out.major = major;
  if (Object.keys(minor).length) out.minor = minor;
  const opposite = { ...(d.oppLine ? { line: true } : {}), ...(d.oppTicks ? { ticks: true } : {}), ...(d.oppLabels ? { labels: true } : {}) };
  if (Object.keys(opposite).length) out.opposite = opposite;
  return cleanLines(out);
}

/** The grid's newer keys for a draft (merged into the axis' grid by the caller). */
export function gridExtrasOf(d: LinesDraft): { width?: number; minorColor?: string; minorWidth?: number; minorDash?: GridDash } {
  const width = num(d.gridWidth);
  const minorWidth = num(d.gridMinorWidth);
  const color = d.gridMinorColor.trim().toLowerCase();
  return {
    ...(width !== null ? { width } : {}),
    ...(HEX.test(color) ? { minorColor: color } : {}),
    ...(minorWidth !== null ? { minorWidth } : {}),
    ...(d.gridMinorDash !== "same" ? { minorDash: d.gridMinorDash } : {}),
  };
}

/** Validation messages (empty = valid). `crossing` / `offset` / `top` say what else the axis carries. */
export function linesErrors(d: LinesDraft, axis: { crossing: boolean; offset: boolean; top: boolean; x: boolean }): string[] {
  const out: string[] = [];
  const range = (label: string, s: string, hi: number, openLo: boolean) => {
    if (s.trim() === "") return;
    const v = num(s);
    if (v === null) out.push(`${label} must be a number.`);
    else if (v > hi || (openLo ? v <= 0 : v < 0)) out.push(`${label} must be ${openLo ? "above 0" : "from 0"} to ${hi} pt.`);
  };
  range("Axis line width", d.lineWidth, MAX_LINE_PT, true);
  range("Major tick length", d.majorLen, MAX_TICK_PT, false);
  range("Major tick width", d.majorWidth, MAX_TICK_WIDTH_PT, true);
  range("Minor tick length", d.minorLen, MAX_TICK_PT, false);
  range("Minor tick width", d.minorWidth, MAX_TICK_WIDTH_PT, true);
  range("Grid width", d.gridWidth, MAX_LINE_PT, true);
  range("Minor grid width", d.gridMinorWidth, MAX_LINE_PT, true);
  for (const [label, c] of [["Axis line color", d.lineColor], ["Minor grid color", d.gridMinorColor]] as const) {
    if (c.trim() !== "" && !HEX.test(c.trim())) out.push(`${label} must be #rrggbb, or blank.`);
  }
  const styled = d.lineShow !== "default" || d.lineWidth.trim() !== "" || d.lineColor.trim() !== "" || d.majorLen.trim() !== "" || d.majorWidth.trim() !== "" ||
    d.minorDir !== "same" || d.minorLen.trim() !== "" || d.minorWidth.trim() !== "" || d.oppLine || d.oppTicks || d.oppLabels;
  if (styled && axis.crossing) out.push("An axis that crosses the other keeps its own line and ticks: clear Cross at, or the Line & ticks fields.");
  if ((d.oppLine || d.oppTicks || d.oppLabels) && axis.offset) out.push("An offset axis cannot also show its opposite side.");
  if ((d.oppLine || d.oppTicks || d.oppLabels) && axis.top && axis.x) out.push("The top of an X axis with a top axis is taken: pick None under Top axis first.");
  return out;
}
