// The look of a curve's drop lines (wave 53, Origin's Drop Lines tab): colour, width, dash and "every n-th point". Pure and lazy (the marks
// chunk and the export wire). The canvas is `lib/uplotDropLines.ts`, the export `calc/figure_drop_look.py`; `tests/fixtures/wire/drop_look.json`
// pins the rules on both sides. A saved value is validated where it is read: a bad one reads as absent. Absent everywhere = today's thin
// dotted line in the curve's colour (the export draws it under the curves; a look draws it over them, as the canvas always has).

import type { SeriesStyle } from "./seriesStyleTypes";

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
