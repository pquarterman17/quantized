// Validation of the gap audit 4 G10 symbol values read from untrusted input
// (a `.dwk`, a graph template, a pinned publication style): review L5. The
// Inspector already validates what it writes; a file is not, and an invalid
// value made the canvas and the export disagree (`markerEvery: 2.5` drew every
// 5th point on screen and every point in the PDF, whose `calc.figure_symbols`
// rejects it). Both sides accept exactly what these accept.

import type { SeriesStyle } from "./seriesStyleTypes";

/** "Symbol every N points": an integer 2..100000 (1 = every point = unset). */
export const validEvery = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 1 && (v as number) <= 1e5;

/** A fill opacity: a number 0..1. */
export const validAlpha = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;

/** A text symbol: 1-3 characters (plan item 24); anything else draws no text, as the export. */
export const validText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && [...v].length <= 3;

/** A text symbol's font size, pt. */
export const validTextSize = (v: unknown): v is number => typeof v === "number" && v >= 4 && v <= 72;

/** `style` without an invalid `markerEvery` / `markerAlpha` / `markerText`. */
export function cleanSymbols<S extends SeriesStyle | null | undefined>(style: S): S {
  if (!style) return style;
  const out = { ...style };
  if (!validEvery(out.markerEvery)) delete out.markerEvery;
  if (!validAlpha(out.markerAlpha)) delete out.markerAlpha;
  if (!validText(out.markerText)) delete out.markerText;
  if (!validTextSize(out.markerTextSize)) delete out.markerTextSize;
  // Wave 53: only the SHAPE is checked here (this module is eager); the colour scale's palette, stops, range and levels are validated where it is
  // applied (`colorScale.cleanColorScale`, on the canvas and in the export wire) and the fixed size range in `sizescatter.sizeFixed`.
  const sc: unknown = out.colorScale;
  if (sc !== undefined && (typeof sc !== "object" || sc === null || Array.isArray(sc))) delete out.colorScale;
  for (const k of ["sizeMin", "sizeMax"] as const) if (out[k] !== undefined && !Number.isFinite(out[k])) delete out[k];
  if (out.sizeScale !== undefined && out.sizeScale !== "sqrt") delete out.sizeScale;
  return out;
}

/** Every channel's style through `cleanSymbols`. */
export const cleanSymbolStyles = (styles: Record<number, SeriesStyle>): Record<number, SeriesStyle> =>
  Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, cleanSymbols(v)]));

// ---- Drop lines (wave 53): the look of a curve's drop lines, colour, width, dash and "every n-th point". Lives here, in the lazy sanitizer
// the marks chunk, the export wire and the template reader already share, so it adds no chunk of its own to the eager preload map. The canvas
// is `lib/uplotDropLines.ts`, the export `calc/figure_drop_look.py`; `tests/fixtures/wire/drop_look.json` pins the rules on both sides. A saved
// value is validated where it is read: a bad one reads as absent. Absent everywhere = today's thin dotted line in the curve's colour (the export
// draws it under the curves; a look draws it over them, as the canvas always has).

export const DROP_DASHES = ["dotted", "solid", "dashed", "dashdot"] as const;
export type DropDash = (typeof DROP_DASHES)[number];
/** Dash patterns in px on the canvas and points in the export (1 px reads as 1 pt). `dotted` is today's pattern. */
export const DROP_PATTERNS: Record<DropDash, readonly number[]> = { dotted: [3, 3], solid: [], dashed: [6, 3], dashdot: [6, 3, 1, 3] };
export const DROP_WIDTH = { min: 0.25, max: 8 } as const;
export const DROP_EVERY_MAX = 100000;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The validated look: only the fields that were set (so `{}` = today's look). */
export interface DropLook { color?: string; width?: number; dash?: DropDash; every?: number }

/** The look a style asks for, or null when it asks for none (today's drawing). */
export function cleanDropLook(s: Pick<SeriesStyle, "dropColor" | "dropWidth" | "dropDash" | "dropEvery"> | undefined): DropLook | null {
  if (!s) return null;
  const { dropColor: c, dropWidth: w, dropDash: d, dropEvery: e } = s;
  const out: DropLook = {};
  if (typeof c === "string" && HEX.test(c)) out.color = c.toLowerCase();
  if (typeof w === "number" && w >= DROP_WIDTH.min && w <= DROP_WIDTH.max) out.width = w;
  if (DROP_DASHES.includes(d as DropDash)) out.dash = d as DropDash;
  if (Number.isInteger(e) && (e as number) >= 2 && (e as number) <= DROP_EVERY_MAX) out.every = e as number;
  return Object.keys(out).length ? out : null;
}

/** The export wire keys of a style's drop look (none without drop lines or without a look). */
export function dropWire(s: SeriesStyle): Record<string, string | number> {
  const l = s.dropLines ? cleanDropLook(s) : null;
  if (!l) return {};
  return { ...(l.color ? { drop_color: l.color } : {}), ...(l.width ? { drop_width: l.width } : {}), ...(l.dash ? { drop_dash: l.dash } : {}), ...(l.every ? { drop_every: l.every } : {}) };
}

/** The style fields a wire look stands for (a pinned publication style restoring a curve). */
export function dropFromWire(w: { drop_color?: string; drop_width?: number; drop_dash?: DropDash; drop_every?: number }): Partial<SeriesStyle> {
  const l = cleanDropLook({ dropColor: w.drop_color, dropWidth: w.drop_width, dropDash: w.drop_dash, dropEvery: w.drop_every });
  return l ? { ...(l.color ? { dropColor: l.color } : {}), ...(l.width ? { dropWidth: l.width } : {}), ...(l.dash ? { dropDash: l.dash } : {}), ...(l.every ? { dropEvery: l.every } : {}) } : {};
}

/** Whether point `i` (the row's position in the curve's data) gets a drop line: the first and then every n-th. */
export const dropKeeps = (i: number, every: number | undefined): boolean => !every || i % every === 0;
