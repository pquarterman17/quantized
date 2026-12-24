// The axis popup's "Line & ticks" draft (plan item 54): the editable strings and switches of `AxisFormat.lines` and of
// the grid's newer keys, and the way back to the format. Split out of `axisDialogModel.ts` (one idea per module).
//
// Where each field lives:
//   lineShow / lineWidth / lineColor      lines.line      ("default" leaves the axis line as it is: the canvas draws none)
//   ticks (the existing Direction field)  AxisFormat.ticks for in / both, lines.major.dir for "none"
//   majorLen / majorWidth                 lines.major
//   minorDir / minorLen / minorWidth      lines.minor     ("same" = the major direction)
//   oppLine / oppTicks / oppLabels        lines.opposite  (unticked = unset, or still off: `linesOff`)
//   linesOff                              what the format turns off (an imported Origin axis with an open side)
//   gridWidth, gridMinor*                 AxisGrid.width, minorColor, minorWidth, minorDash

import type { AxisFormat, GridDash } from "./axisFormat";
import { cleanLines, MAX_LINE_PT, MAX_TICK_PT, MAX_TICK_WIDTH_PT, type AxisLines, type TickDir } from "./axisLines";

/** One typed tick's own look (`lines.special`), as the popup's row edits it. */
export interface SpecialDraft {
  color: string;
  /** pt */
  length: string;
  grid: boolean;
  gridColor: string;
  gridWidth: string;
}

export const emptySpecial: SpecialDraft = { color: "", length: "", grid: false, gridColor: "", gridWidth: "" };

/** What an axis can turn off explicitly: its own line, and each part of the opposite side. */
export type LineOff = "own" | "line" | "ticks" | "labels";

export interface LinesDraft {
  /** The parts the format turned off when the popup opened; absent when none (every axis nobody imported). An unticked
   *  opposite part listed here is stored as off again, so an edit of anything else does not put a box side back. */
  linesOff?: readonly LineOff[];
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
  /** Tick labels (`lines.labels`): shown (the default), colour, font family, bold. */
  labelShow: boolean;
  labelColor: string;
  labelFamily: string;
  labelBold: boolean;
  /** Special ticks by position (`String(at)`), for the positions typed under Tick positions. */
  specials: Record<string, SpecialDraft>;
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
  const off: LineOff[] = [
    ...(l?.line?.show === false ? (["own"] as const) : []),
    ...(["line", "ticks", "labels"] as const).filter((k) => l?.opposite?.[k] === false),
  ];
  return {
    ...(off.length ? { linesOff: off } : {}),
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
    labelShow: l?.labels?.show !== false,
    labelColor: l?.labels?.color ?? "",
    labelFamily: l?.labels?.family ?? "",
    labelBold: !!l?.labels?.bold,
    specials: Object.fromEntries(
      (l?.special ?? []).map((t) => [String(t.at), { color: t.color ?? "", length: str(t.length), grid: !!t.grid, gridColor: t.grid?.color ?? "", gridWidth: str(t.grid?.width) }]),
    ),
  };
}

/** The Direction field as stored: the effective major direction (lines wins over the older `ticks`). */
export const directionOf = (fmt: AxisFormat): TickDir => cleanLines(fmt.lines)?.major?.dir ?? fmt.ticks ?? "out";

/** `lines` for a draft whose Direction field reads `dir`, or undefined when it holds nothing. */
export function linesOf(d: LinesDraft, dir: TickDir, positions: readonly number[] = []): AxisLines | undefined {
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
  const part = (k: "line" | "ticks" | "labels", on: boolean) => (on || d.linesOff?.includes(k) ? { [k]: on } : {});
  const opposite: AxisLines["opposite"] = { ...part("line", d.oppLine), ...part("ticks", d.oppTicks), ...part("labels", d.oppLabels) };
  if (Object.keys(opposite).length) out.opposite = opposite;
  const labels = {
    ...(d.labelShow ? {} : { show: false }),
    ...(HEX.test(d.labelColor.trim()) ? { color: d.labelColor.trim().toLowerCase() } : {}),
    ...(d.labelFamily.trim() ? { family: d.labelFamily.trim() } : {}),
    ...(d.labelBold ? { bold: true } : {}),
  };
  if (Object.keys(labels).length) out.labels = labels;
  // Only a position that is still a typed tick keeps its look.
  const special = positions.flatMap((at) => {
    const sp = d.specials[String(at)];
    if (!sp) return [];
    const length = num(sp.length);
    const gw = num(sp.gridWidth);
    const gc = sp.gridColor.trim().toLowerCase();
    const t = {
      at,
      ...(HEX.test(sp.color.trim()) ? { color: sp.color.trim().toLowerCase() } : {}),
      ...(length !== null ? { length } : {}),
      ...(sp.grid ? { grid: { ...(HEX.test(gc) ? { color: gc } : {}), ...(gw !== null ? { width: gw } : {}) } } : {}),
    };
    return Object.keys(t).length > 1 ? [t] : [];
  });
  if (special.length) out.special = special;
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
  for (const [at, sp] of Object.entries(d.specials)) {
    range(`Tick ${at} length`, sp.length, MAX_TICK_PT, false);
    range(`Tick ${at} grid width`, sp.gridWidth, MAX_LINE_PT, true);
    for (const c of [sp.color, sp.gridColor]) if (c.trim() !== "" && !HEX.test(c.trim())) out.push(`Tick ${at}: a color must be #rrggbb, or blank.`);
  }
  if (d.labelColor.trim() !== "" && !HEX.test(d.labelColor.trim())) out.push("Tick label color must be #rrggbb, or blank.");
  if (d.labelFamily.trim() !== "" && !/^[\w .,()+-]{1,64}$/.test(d.labelFamily.trim())) out.push("Tick label font: letters, digits, spaces and . , ( ) + - only, at most 64.");
  for (const [label, c] of [["Axis line color", d.lineColor], ["Minor grid color", d.gridMinorColor]] as const) {
    if (c.trim() !== "" && !HEX.test(c.trim())) out.push(`${label} must be #rrggbb, or blank.`);
  }
  const styled = d.lineShow !== "default" || d.lineWidth.trim() !== "" || d.lineColor.trim() !== "" || d.majorLen.trim() !== "" || d.majorWidth.trim() !== "" ||
    d.minorDir !== "same" || d.minorLen.trim() !== "" || d.minorWidth.trim() !== "" || d.oppLine || d.oppTicks || d.oppLabels ||
    !d.labelShow || d.labelColor.trim() !== "" || d.labelFamily.trim() !== "" || d.labelBold || Object.keys(d.specials).length > 0;
  if (styled && axis.crossing) out.push("An axis that crosses the other keeps its own line and ticks: clear Cross at, or the Line & ticks fields.");
  if ((d.oppLine || d.oppTicks || d.oppLabels) && axis.offset) out.push("An offset axis cannot also show its opposite side.");
  if ((d.oppLine || d.oppTicks || d.oppLabels) && axis.top && axis.x) out.push("The top of an X axis with a top axis is taken: pick None under Top axis first.");
  return out;
}
