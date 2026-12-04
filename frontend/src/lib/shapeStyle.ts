// The look of a drawn line, arrow or box beyond what `lib/shapeLook.ts` defaults (plan item 56, P69 to P74): the dash list, and
// the arrow heads (which ends, length and width in points, filled or open). Pure and uPlot-free, so any plot that can say where a
// shape's points are on its canvas draws them with `lib/shapeDraw.ts`. The export's twin is `calc/figure_shape_look.py`;
// `tests/fixtures/wire/shape_look.json` pins both to the same numbers.
//
// Stored in ONE nested key, `Shape.look`, which the eager sanitizer passes through whole (`hd`, `hl`, `hw`, `ho`, `ds`). v0.46.0's
// sanitizeShapes builds a shape key by key and reads none of them, so it drops them: a plainer figure. The one value that could
// DRAW WRONGLY there is a head on another end than the end head every arrow had, so the popup writes the head choice as the
// kind too: a head at the end (end, both) is kind "arrow", a head only at the start or none is kind "line" (v0.46.0 then draws a
// plain line, never a head at the wrong end).
import type { Shape } from "./types";

export type ShapeDash = "dash" | "dot" | "dashdot" | "dashdotdot" | "shortdash" | "shortdot";

/** The dash list: canvas px, drawn as these arrays on screen and in points (1 px = 0.75 pt, divided by the line width as matplotlib
 *  multiplies a dash by it) in the export. "dash" is the one dash every shape had (`dash: true`). */
export const SHAPE_DASHES: readonly { id: "solid" | ShapeDash; label: string; px: readonly number[] }[] = [
  { id: "solid", label: "Solid", px: [] },
  { id: "dash", label: "Dash", px: [9, 5] },
  { id: "dot", label: "Dot", px: [2, 4] },
  { id: "dashdot", label: "Dash dot", px: [9, 4, 2, 4] },
  { id: "dashdotdot", label: "Dash dot dot", px: [9, 4, 2, 4, 2, 4] },
  { id: "shortdash", label: "Short dash", px: [4, 3] },
  { id: "shortdot", label: "Short dot", px: [1.5, 3] },
];

/** The dash of a shape as the picker shows it. */
export function shapeDashId(s: Pick<Shape, "dash" | "look">): "solid" | ShapeDash {
  return s.look?.ds ?? (s.dash ? "dash" : "solid");
}

/** The canvas dash array of a shape: its own style, else the one dash a `dash: true` shape always had, else solid. */
export function shapeDashPx(s: Pick<Shape, "dash" | "look">): number[] {
  const id = shapeDashId(s);
  return [...(SHAPE_DASHES.find((d) => d.id === id)?.px ?? [])];
}

/** Which ends carry a head: an arrow without a choice has the head at its end, a line none. */
export function headEnds(s: Pick<Shape, "kind" | "look">): { start: boolean; end: boolean } {
  const hd = s.look?.hd ?? (s.kind === "arrow" ? "e" : "");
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
export const hasHeadLook = (s: Pick<Shape, "look">): boolean => !!s.look && ("hd" in s.look || "hl" in s.look || "hw" in s.look || "ho" in s.look);

/** The heads to draw, in canvas px, or null when none. `widthPx` is the line width. */
export function resolveHeads(s: Pick<Shape, "kind" | "look" | "width">, widthPx: number): { start: boolean; end: boolean; len: number; wid: number; open: boolean } | null {
  const { start, end } = headEnds(s);
  if (!start && !end) return null;
  const d = defaultHeadPt(widthPx);
  return { start, end, len: (s.look?.hl ?? d.len) * (4 / 3), wid: (s.look?.hw ?? d.wid) * (4 / 3), open: !!s.look?.ho };
}
