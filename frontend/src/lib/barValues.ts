// The value on a bar (wave 52, `bar-values`, Origin's data labels of a column): what is written and where. Pure and lazy (the marks chunk).
// The export is `calc/figure_bar_values.py`; `tests/fixtures/wire/bar_values.json` pins the text and the placement rule on both sides, and
// its docstring states them. A saved value is validated where it is read: a bad one is read as absent.

import { cleanOriginLook, type OriginLook } from "./barValueOrigin";
import type { SeriesStyle } from "./seriesStyleTypes";
import { stackTotalLabel } from "./uplotStackTotals";

export const BAR_VALUE_POSITIONS = ["outside", "inside", "centre", "foot"] as const;
export type BarValuePosition = (typeof BAR_VALUE_POSITIONS)[number];
export type BarValueFmt = "auto" | "fixed" | "sci";
export const DEFAULT_VALUE_PT = 9;
export const GAP_PT = 3;
export const PAD_PT = 2;
const CHAR_EM = 0.6;
const HEX = /^#[0-9a-fA-F]{6}$/;
const TOKEN = /^--[a-z0-9-]+$/;

/** The validated label of one series: every field settled. */
export interface BarValueSpec {
  position: BarValuePosition;
  fmt: BarValueFmt;
  digits?: number;
  size: number;
  /** Token or hex; absent = the plot's ink. */
  color?: string;
  turn: boolean;
  percent: boolean;
  /** An imported Origin label (F-1270, `lib/barValueOrigin.ts`): its own size, text, offsets and placement; `position` is its. */
  origin?: OriginLook;
}

/** The label a style asks for, or null (no label: the default). */
export function cleanBarValue(s: SeriesStyle | undefined): BarValueSpec | null {
  if (!s?.bars) return null;
  const d = s.barValueDigits;
  const z = s.barValueSize;
  const c = s.barValueColor;
  const color = typeof c === "string" && (HEX.test(c) || TOKEN.test(c)) ? c : undefined;
  if (!s.barValue || !BAR_VALUE_POSITIONS.includes(s.barValue)) {
    const origin = cleanOriginLook(s.barValueOrigin); // no label of the user's: the one Origin drew
    return origin ? { position: origin.position, fmt: "auto", size: DEFAULT_VALUE_PT, color, turn: false, percent: false, origin } : null;
  }
  return {
    position: s.barValue,
    fmt: s.barValueFmt === "fixed" || s.barValueFmt === "sci" ? s.barValueFmt : "auto",
    digits: Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 8 ? d : undefined,
    size: typeof z === "number" && Number.isFinite(z) && z >= 4 && z <= 72 ? z : DEFAULT_VALUE_PT,
    color: typeof c === "string" && (HEX.test(c) || TOKEN.test(c)) ? c : undefined,
    turn: s.barValueTurn === true,
    percent: s.barValueShare === "percent",
  };
}

/** The text of a value. */
export function formatValue(v: number, fmt: BarValueFmt, digits: number | undefined, percent = false): string {
  let text: string;
  if (fmt === "fixed") text = v.toFixed(digits ?? 2);
  else if (fmt === "sci") text = v.toExponential(digits ?? 2);
  else text = percent ? String(Number(v.toFixed(1))) : stackTotalLabel(v);
  if (/^-0(\.0+)?$/.test(text)) text = text.slice(1);
  return percent ? `${text} %` : text;
}

/** The label's extent in points: `along` its bar's value axis and `across` it. A bar is `vertical` or not; the label runs along the bar when it
 *  is turned on a vertical bar, or level on a horizontal one. */
export function labelExtent(text: string, size: number, turn: boolean, vertical: boolean): { along: number; across: number } {
  const [w, h] = [CHAR_EM * size * text.length, size];
  return (vertical ? turn : !turn) ? { along: w, across: h } : { along: h, across: w };
}

/** Where a label goes, in points: the asked position, "outside" (moved, or asked for), or null (left out). `length` and `width` are the bar's
 *  along and across its value axis, `room` the space between its end and the edge of the plot. */
export function placeLabel(position: BarValuePosition, length: number, width: number, room: number, along: number, across: number): BarValuePosition | null {
  if (position !== "outside" && along + 2 * PAD_PT <= length && across <= width) return position;
  return room >= along + GAP_PT ? "outside" : null;
}

/** `[ha, va]` of a label that extends `side` (+1 up or right, -1 down or left, 0 centred) from its anchor on a bar of this orientation. */
export function alignment(side: number, vertical: boolean, turn: boolean): [CanvasTextAlign, CanvasTextBaseline] {
  const s = side > 0 ? 1 : side < 0 ? -1 : 0;
  if (vertical && !turn) return ["center", (["middle", "bottom", "top"] as const)[s === 0 ? 0 : s > 0 ? 1 : 2]];
  if (vertical || !turn) return [(["center", "left", "right"] as const)[s === 0 ? 0 : s > 0 ? 1 : 2], "middle"];
  return ["center", (["middle", "top", "bottom"] as const)[s === 0 ? 0 : s > 0 ? 1 : 2]];
}
