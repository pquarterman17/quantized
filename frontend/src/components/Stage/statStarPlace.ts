// A page's significance star stays clear of the bracket line it belongs to, and inside the frame (the export twin is `calc/figure_star_place.py`;
// both read `tests/fixtures/wire/star_place.json`). Lengths in one unit with y UP: a star whose box (`size` tall; "bc" stands on its y, "tc" hangs
// from it) comes within `gap` of a bar of a bracket it stands in is moved clear: a "bc" star stands `gap` over the bar, or, when
// that would cross `ceil` (the frame's top edge), hangs `gap` under it, inside the bracket; a "tc" star hangs `gap` under the bar, or, when that
// would cross `floor` (the frame's bottom edge), stands over it. Nothing else moves.
export const STAR_GAP_PT = 3;
export const STAR_SIZE_EM = 1.15;
/** The width of a star text per character, in font sizes. */
export const STAR_CHAR_EM = 0.6;

export function starPlace(anchor: "tc" | "bc", y: number, bars: readonly number[], size: number, gap: number, floor: number, ceil = Infinity): { anchor: "tc" | "bc"; y: number } {
  const [lo, hi] = anchor === "bc" ? [y, y + size] : [y - size, y];
  const hit = bars.filter((b) => lo - gap <= b && b <= hi + gap);
  if (!hit.length) return { anchor, y };
  const over = Math.max(...hit) + gap;
  const under = Math.min(...hit) - gap;
  if (anchor === "tc" && under - size >= floor) return { anchor: "tc", y: under };
  return over + size <= ceil ? { anchor: "bc", y: over } : { anchor: "tc", y: under };
}

/** A free end of a bracket's arm and the level of its bar, in the star's units (x right, y UP). */
export interface StarArm {
  x: number;
  y: number;
  bar: number;
}

/** The share of a slot a box's whisker cap spans on each side of its centre (screen: 0.15, export: matplotlib's default 0.125). */
export const CAP_HALF_SLOT = 0.15;

/** The centre a star takes so its box (`width` across, `size` tall, "bc" standing on `y`, "tc" hanging from it) clears the whisker caps under the
 *  arms of its bracket: an arm whose end the box reaches (its box comes within `gap` of the end, on the side the arm points to) keeps the box `gap` clear
 *  of its cap (`capHalf` each side of the arm). The star moves toward the inside of the bracket only as far as it must; with no room between two arms it
 *  sits midway between them. A star that reaches no arm stays (the export twin is `calc/figure_star_place.star_nudge`; `tests/fixtures/wire/star_nudge.json`). */
export function starNudge(cx: number, anchor: "tc" | "bc", y: number, size: number, width: number, arms: readonly StarArm[], capHalf: number, gap: number): number {
  const [bottom, top] = anchor === "bc" ? [y, y + size] : [y - size, y];
  let lo = -Infinity;
  let hi = Infinity;
  for (const a of arms) {
    const reaches = a.y < a.bar ? bottom <= a.y + gap : top >= a.y - gap; // the arm hangs below its bar, or rises over it
    if (!reaches) continue;
    if (a.x <= cx) lo = Math.max(lo, a.x + capHalf + gap + width / 2);
    else hi = Math.min(hi, a.x - capHalf - gap - width / 2);
  }
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(Math.max(cx, lo), hi);
}
