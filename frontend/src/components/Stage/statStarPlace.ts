// A page's significance star stays clear of the bracket line it belongs to, and inside the frame (the export twin is `calc/figure_star_place.py`;
// both read `tests/fixtures/wire/star_place.json`). Lengths in one unit with y UP: a star whose box (`size` tall; "bc" stands on its y, "tc" hangs
// from it) comes within `gap` of a bar of a bracket it stands in is moved clear: a "bc" star stands `gap` over the bar, or, when
// that would cross `ceil` (the frame's top edge), hangs `gap` under it, inside the bracket; a "tc" star hangs `gap` under the bar, or, when that
// would cross `floor` (the frame's bottom edge), stands over it. Nothing else moves.
export const STAR_GAP_PT = 3;
export const STAR_SIZE_EM = 1.15;

export function starPlace(anchor: "tc" | "bc", y: number, bars: readonly number[], size: number, gap: number, floor: number, ceil = Infinity): { anchor: "tc" | "bc"; y: number } {
  const [lo, hi] = anchor === "bc" ? [y, y + size] : [y - size, y];
  const hit = bars.filter((b) => lo - gap <= b && b <= hi + gap);
  if (!hit.length) return { anchor, y };
  const over = Math.max(...hit) + gap;
  const under = Math.min(...hit) - gap;
  if (anchor === "tc" && under - size >= floor) return { anchor: "tc", y: under };
  return over + size <= ceil ? { anchor: "bc", y: over } : { anchor: "tc", y: under };
}
