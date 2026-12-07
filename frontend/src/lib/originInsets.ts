// The INSET containment rule: which decoded layer frames are insets of which
// parent layer (an Origin layer drawn inside another layer's frame, such as a
// histogram of the residuals in the corner of a scatter). Pure geometry, lazy
// with its only importer `originPanels.ts`.
//
// ONE rule, in two languages: `quantized.io.origin_project.opju_frame_insets`
// applies the same rule to the same frames when the importer decides whether
// a histogram inset may be drawn, and both are pinned against
// `tests/fixtures/wire/inset_containment.json` (`originInsets.test.ts`,
// `tests/test_io_origin_frame_insets.py`). Change one, change both.
//
// A frame `f` is an INSET of `g` when
//   - `f` lies inside `g` (every edge, no tolerance: the frames are decoded
//     page-unit integers) and is not the same rectangle, and
//   - `f` covers at most half of `g` (a frame that fills its host is an
//     overlay of it, not an inset: the coincident-overlay path owns that), and
//   - `g` is its ONLY container, and `g` is itself inside nothing.
// A frame inside two others, or inside an inset (nesting past one level), or
// an inset that overlaps anything but its parent, REFUSES the whole page: the
// caller keeps the ordinal fallback it always had. Any two other frames that
// overlap by more than 2 % of the smaller one refuse the page too (the
// tiled-grid rule `originPanels.ts` always had).

import { area, isDegenerate, overlapArea, type FrameQuad } from "./frameGeometry";

/** Overlap this large relative to the SMALLER frame means two frames are not
 *  tiling the page. */
export const OVERLAP_TOL_FRACTION = 0.02;
/** An inset covers at most this fraction of its parent's area. */
export const INSET_MAX_AREA_FRACTION = 0.5;

function inside(f: FrameQuad, g: FrameQuad): boolean {
  const within = f.left >= g.left && f.top >= g.top && f.right <= g.right && f.bottom <= g.bottom;
  const same = f.left === g.left && f.top === g.top && f.right === g.right && f.bottom === g.bottom;
  return within && !same && area(f) <= INSET_MAX_AREA_FRACTION * area(g);
}

/** Each frame's inset parent (an index into `frames`), `null` for a frame
 *  that is not an inset; or `null` for the whole result when the frames
 *  cannot be placed: a nested or doubly-contained inset, or any other
 *  overlap. Every frame must be a decoded, non-degenerate quad. */
export function insetParents(frames: readonly FrameQuad[]): (number | null)[] | null {
  const n = frames.length;
  if (frames.some(isDegenerate)) return null;
  const containers = frames.map((f, i) => frames.flatMap((g, j) => (j !== i && inside(f, g) ? [j] : [])));
  const parents: (number | null)[] = new Array<number | null>(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (containers[i].length === 0) continue;
    const parent = containers[i][0];
    if (containers[i].length > 1 || containers[parent].length > 0) return null;
    parents[i] = parent;
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (parents[i] === j || parents[j] === i) continue;
      const ov = overlapArea(frames[i], frames[j]);
      const smaller = Math.min(area(frames[i]), area(frames[j]));
      if (ov > 0 && smaller > 0 && ov / smaller > OVERLAP_TOL_FRACTION) return null;
    }
  }
  return parents;
}
