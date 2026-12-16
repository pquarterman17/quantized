// An imported arrow or line stays on its note when the note's text is FIXED (F-1215, `lib/originTextSize.ts`). Origin draws a callout from the edge of
// a note's box; the fixed-size box is smaller than Origin's, so a tail that lay on or inside the ORIGINAL box would start in empty space. An end that
// was on the original box moves to the new one; the end that points at data never moves. Pure; the export's twin is `calc/figure_note_attach.py` and
// `tests/fixtures/wire/note_attach.json` pins both. Lazy only (the shapes chunk reads it). Boxes are left, top, width, height, y DOWN.

export type Pt = readonly [number, number];
export type Box = readonly [number, number, number, number];
/** An end this far (in ems of the note's ORIGINAL size) outside the original box is still on it. */
export const TOL_EM = 0.4;

/** `box` scaled by `k` about `anchor` (the point the note is placed by): the note's box at another text size. */
export const scaledBox = (b: Box, a: Pt, k: number): Box => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, b[2] * k, b[3] * k];

const inside = (p: Pt, b: Box, tol: number): boolean => b[0] - tol <= p[0] && p[0] <= b[0] + b[2] + tol && b[1] - tol <= p[1] && p[1] <= b[1] + b[3] + tol;

/** Where the segment a to b first meets the box edge, going from a; null if it never does. */
function firstHit(a: Pt, b: Pt, box: Box): Pt | null {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const [l, t, r, bt] = [box[0], box[1], box[0] + box[2], box[1] + box[3]];
  let best: [number, Pt] | null = null;
  const edges: [number, number, number, boolean][] = [[l, t, bt, true], [r, t, bt, true], [t, l, r, false], [bt, l, r, false]];
  for (const [edge, lo, hi, vertical] of edges) {
    const d = vertical ? dx : dy;
    if (d === 0) continue;
    const s = (edge - (vertical ? a[0] : a[1])) / d;
    if (s < 0 || s > 1) continue;
    const cross = vertical ? a[1] + s * dy : a[0] + s * dx;
    if (cross >= lo - 1e-9 && cross <= hi + 1e-9 && (best === null || s < best[0])) best = [s, vertical ? [edge, cross] : [cross, edge]];
  }
  return best ? best[1] : null;
}

function nearestEdge(p: Pt, box: Box): Pt {
  const [l, t, r, b] = [box[0], box[1], box[0] + box[2], box[1] + box[3]];
  if (l < p[0] && p[0] < r && t < p[1] && p[1] < b) {
    const d = Math.min(p[0] - l, r - p[0], p[1] - t, b - p[1]);
    return d === p[0] - l ? [l, p[1]] : d === r - p[0] ? [r, p[1]] : d === p[1] - t ? [p[0], t] : [p[0], b];
  }
  return [Math.min(Math.max(p[0], l), r), Math.min(Math.max(p[1], t), b)];
}

const level = (a: Pt, b: Pt): boolean => Math.abs(a[1] - b[1]) <= 1e-6 * Math.max(1, Math.abs(a[1]));

/** Where the end `end` of a line goes when the note's box shrinks from `old` to `box`: null when the end was not on the old box (within `tol`).
 *  Else the point where the line from the far end `other` first meets the new box (it never crosses the note's text), or, when it misses the box, the
 *  nearest new-edge point. A LEVEL line (the same height at both ends) takes HALF the tolerance: a callout's tail meets the box (the four attach pages
 *  measure 0 to 0.18 em off it) while a swatch stands a gap from its note (XRD Graph4's hand-built legend row, a tan line then `BiCu-10`: 0.26 em),
 *  and is left where Origin put it (F-1222). */
export const attachEnd = (end: Pt, other: Pt, old: Box, box: Box, tol: number): Pt | null =>
  inside(end, old, level(end, other) ? tol / 2 : tol) ? (firstHit(other, end, box) ?? nearestEdge(end, box)) : null;
