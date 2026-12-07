// The look of a drawn line, arrow or box beyond what `lib/shapeLook.ts` defaults (plan item 56, P69 to P74): the dash list, and
// the arrow heads (which ends, length and width in points, filled or open). Pure and uPlot-free, so any plot that can say where a
// shape's points are on its canvas draws them with `lib/shapeDraw.ts`. The export's twin is `calc/figure_shape_look.py`;
// `tests/fixtures/wire/shape_look.json` pins both to the same numbers.
//
// Stored in ONE nested key, `Shape.look` (`hd`, `hl`, `hw`, `ho`, `ds`), read key by key through `lib/objectLookRead.ts`. v0.46.0's
// sanitizeShapes builds a shape key by key and reads none of them, so it drops them: a plainer figure. The one value that could
// DRAW WRONGLY there is a head on another end than the end head every arrow had, so the popup writes the head choice as the
// kind too: a head at the end (end, both) is kind "arrow", a head only at the start or none is kind "line" (v0.46.0 then draws a
// plain line, never a head at the wrong end).
import { readShapeLook, type DashKind } from "./objectLookRead";
import type { Shape } from "./types";

export type { DashKind as ShapeDash } from "./objectLookRead";

/** The dash kinds: the names and lengths of `curve-line`'s `lib/dashList.ts` (points; a canvas px is read as a point throughout this
 *  app), the SAME numbers on screen and in the export, absolute (not scaled by the line width). When that lane lands this table is
 *  deleted for its `dashPattern`. "solid" has none. "dash" is NOT a kind: it is the one dash a shape had before this popup
 *  (`dash: true`, 9 on 5 off), kept to the pixel and never stored as a `look.ds`. */
export const SHAPE_DASHES: readonly { id: "solid" | "dash" | DashKind; label: string; px: readonly number[] }[] = [
  { id: "solid", label: "Solid", px: [] },
  { id: "dash", label: "Dash (original)", px: [9, 5] },
  { id: "dashed", label: "Dashed", px: [8, 4] },
  { id: "dotted", label: "Dotted", px: [2, 4] },
  { id: "dashdot", label: "Dash dot", px: [8, 4, 2, 4] },
  { id: "dashdotdot", label: "Dash dot dot", px: [8, 4, 2, 4, 2, 4] },
  { id: "shortdash", label: "Short dash", px: [4, 2] },
  { id: "shortdot", label: "Short dot", px: [1, 2] },
  { id: "shortdashdot", label: "Short dash dot", px: [4, 2, 1, 2] },
];

/** The dash of a shape as the picker shows it. */
export function shapeDashId(s: Pick<Shape, "dash" | "look">): "solid" | "dash" | DashKind {
  return readShapeLook(s.look)?.ds ?? (s.dash ? "dash" : "solid");
}

/** The canvas dash array of a shape: its own kind, else the one dash a `dash: true` shape always had, else solid. */
export function shapeDashPx(s: Pick<Shape, "dash" | "look">): number[] {
  const id = shapeDashId(s);
  return [...(SHAPE_DASHES.find((d) => d.id === id)?.px ?? [])];
}

/** Which ends carry a head: an arrow without a choice has the head at its end, a line none. */
export function headEnds(s: Pick<Shape, "kind" | "look">): { start: boolean; end: boolean } {
  const hd = readShapeLook(s.look)?.hd ?? (s.kind === "arrow" ? "e" : "");
  return { start: hd.includes("s"), end: hd.includes("e") };
}

/** A head's length and full width in points when the shape sets neither: the head every arrow had, `8 + 2 x width` px along the
 *  barb at a half angle of pi/7 (`drawArrowhead`), as length and width. */
export function defaultHeadPt(widthPx: number): { len: number; wid: number } {
  const size = 8 + widthPx * 2;
  return { len: round2(size * Math.cos(Math.PI / 7) * 0.75), wid: round2(2 * size * Math.sin(Math.PI / 7) * 0.75) };
}
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Whether the shape sets anything about its heads (else the legacy head is drawn, to the same pixels as before). */
export const hasHeadLook = (s: Pick<Shape, "look">): boolean => {
  const k = readShapeLook(s.look);
  return !!k && (k.hd !== undefined || k.hl !== undefined || k.hw !== undefined || k.ho !== undefined);
};

/** The heads to draw, in canvas px, or null when none. `widthPx` is the line width. */
export function resolveHeads(s: Pick<Shape, "kind" | "look" | "width">, widthPx: number): { start: boolean; end: boolean; len: number; wid: number; open: boolean; shape?: NonNullable<Shape["look"]>["hk"] } | null {
  const { start, end } = headEnds(s);
  if (!start && !end) return null;
  const d = defaultHeadPt(widthPx);
  const k = readShapeLook(s.look);
  return { start, end, len: (k?.hl ?? d.len) * (4 / 3), wid: (k?.hw ?? d.wid) * (4 / 3), open: !!k?.ho, ...(k?.hk ? { shape: k.hk } : {}) };
}
