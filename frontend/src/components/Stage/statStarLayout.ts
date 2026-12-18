// A page's significance stars keep clear of every line, box and other star, and stay at their bracket (the export twin is
// `calc/figure_star_layout.py`; both read `tests/fixtures/wire/star_layout.json`). Lengths in one unit, y UP: a star belongs to the bracket whose span
// holds its x; its box is tried over the bar, then under it (the side Origin wrote it on first), sliding along the bracket (its centre stays in the span)
// and, only while a place is free, lifting by a share of its height; a place is free when the box, grown by `pad`, meets no obstacle rectangle and no
// star placed before it, and stays in the frame. The nearest free place wins; none free: the centre may pass an end of the bracket by up to half the box's width; still none: the place at the bar that meets the fewest things.
export type StarRect = readonly [number, number, number, number];
export interface LayoutStar {
  cx: number;
  y: number;
  anchor: "tc" | "bc";
  w: number;
  h: number;
  x1: number;
  x2: number;
  bar: number | null;
}
export type Laid = { cx: number; anchor: "tc" | "bc"; y: number } | null;

const ASTERISK_EM = 0.4;
const CHAR_EM = 0.6;
const LIFTS = { over: 2, under: 1 } as const;
const STAR_HIT = 10;
const LIFT_SHARE = 0.6;
const INK_SHARE = 0.6; // the share of a star's box its glyph fills (an asterisk sits in the top of it)
const FINE = 12; // the overhang search slides in steps of this fraction of the width
const OVERHANG = 0.75; // a star with no free place in its span may stand this share of its width past an end

/** The box width of `text` set at `font` (an asterisk is narrow). */
export const starWidth = (text: string, font: number): number => [...text].reduce((w, c) => w + (c === "*" ? ASTERISK_EM : CHAR_EM), 0) * font;

const hits = (b: StarRect, rects: readonly StarRect[], pad: number): number => rects.filter((r) => r[0] - pad < b[2] && r[2] + pad > b[0] && r[1] - pad < b[3] && r[3] + pad > b[1]).length;

type Best = { cost: [number, number, number]; at: { cx: number; anchor: "tc" | "bc"; y: number } };

/** The cheapest place of one star at `pad`: fewest things met, then nearest side and lift, then smallest slide. */
function search(s: LayoutStar, bar: number, near: readonly StarRect[], placed: readonly StarRect[], frame: StarRect, gap: number, pad: number, reach = 0, fine = false, only?: "over" | "under"): Best | null {
  const { w, h } = s;
  const [left, floor, right, ceil] = frame;
  const sides = s.anchor === "bc" || s.y - bar > gap ? (["over", "under"] as const) : (["under", "over"] as const);
  const step = Math.max(w / (fine ? FINE : 3), 1e-6);
  const n = Math.floor((Math.max(s.x2 - s.x1, 0) + 2 * reach) / step) + 1;
  const offsets = [0, ...Array.from({ length: n }, (_, k) => [(k + 1) * step, -(k + 1) * step]).flat()].sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  let best: Best | null = null;
  sides.forEach((side, si) => {
    if (only && side !== only) return;
    for (let lift = 0; lift <= LIFTS[side]; lift++) {
      const bottom = side === "over" ? bar + gap + lift * LIFT_SHARE * h : bar - gap - lift * LIFT_SHARE * h - h;
      if (bottom < floor || bottom + h > ceil) continue;
      for (const d of offsets) {
        const cx = s.cx + d;
        if (cx < s.x1 - reach || cx > s.x2 + reach || cx - w / 2 < left || cx + w / 2 > right) continue;
        const box: StarRect = [cx - w / 2, bottom, cx + w / 2, bottom + h];
        const bad = hits(box, near, pad) + STAR_HIT * hits(box, placed, pad);
        if (bad && lift) continue; // a place that meets something stays at the bar
        const cost: [number, number, number] = [bad, si * (LIFTS.over + 1) + lift, Math.abs(d)];
        const b = best?.cost;
        if (!b || cost[0] < b[0] || (cost[0] === b[0] && (cost[1] < b[1] || (cost[1] === b[1] && cost[2] < b[2])))) {
          best = { cost, at: { cx, anchor: side === "over" ? "bc" : "tc", y: side === "over" ? bottom : bottom + h } };
        }
      }
    }
  });
  return best;
}

/** No free place inside the span: the nearest free place with the centre past an end of the bracket by at most OVERHANG of the width (the box still
 *  touches the bracket's end), at `pad`, a third of it and none (the frame's sides given 2/3 of `pad` of slack); null when that is no free place either. */
function overhang(s: LayoutStar, bar: number, near: readonly StarRect[], placed: readonly StarRect[], frame: StarRect, gap: number, pad: number, only?: "over" | "under"): Best | null {
  const slack = (2 * pad) / 3; // the box's side room is glyph-free: it may stand this far past the frame
  const wide: StarRect = [frame[0] - slack, frame[1], frame[2] + slack, frame[3]];
  for (const p of [pad, pad / 3, 0]) {
    const found = search(s, bar, near, placed, wide, gap, p, OVERHANG * s.w, true, only);
    if (found && !found.cost[0]) return found;
  }
  return null;
}

/** `(cx, anchor, y)` per star, or null where no place exists (the star keeps its own). A star with no `bar` has no bracket and is not moved. When no
 *  place is free at `pad` the search runs again at a third of it (the glyph's own side room) before it settles for the fewest things met. */
export function layoutStars(stars: readonly LayoutStar[], obstacles: readonly StarRect[], frame: StarRect, gap: number, pad: number): Laid[] {
  const placed: StarRect[] = [];
  return stars.map((s) => {
    if (s.bar === null) return null;
    const { w, h, bar } = s;
    const near = obstacles.filter((r) => r[2] >= s.x1 - w && r[0] <= s.x2 + w && r[3] >= bar - 6 * h && r[1] <= bar + 6 * h);
    let best = search(s, bar, near, placed, frame, gap, pad);
    if (best && best.cost[0]) {
      const tight = search(s, bar, near, placed, frame, gap, pad / 3);
      if (tight && !tight.cost[0]) best = tight;
    }
    let usedH = h;
    if (best && !best.cost[0] && best.cost[1]) {
      // nested brackets: the star's INK (an asterisk fills about the top INK_SHARE of its box) between two bars, at the bar, beats a free place only reached by lifting past a bar
      const low: LayoutStar = { ...s, h: h * INK_SHARE };
      let snug = search(low, bar, near, placed, frame, gap / 2, pad * 0.2);
      if (!snug || snug.cost[0]) snug = search(low, bar, near, placed, frame, gap / 2, pad * 0.2, OVERHANG * w, true);
      if (snug && !snug.cost[0] && snug.cost[1] < best.cost[1]) { best = snug; usedH = h * INK_SHARE; }
    }
    if (best && best.cost[0]) best = overhang(s, bar, near, placed, frame, gap, pad) ?? best;
    const outer = s.anchor === "bc" || s.y - bar > gap ? "over" : "under"; // Origin's side: a star that fell inside its bracket tries the outside with the overhang
    if (best && (best.at.anchor === "bc" ? "over" : "under") !== outer) best = overhang(s, bar, near, placed, frame, gap, pad, outer) ?? best;
    if (!best) return null;
    const at = best.at;
    const bot = at.anchor === "bc" ? at.y : at.y - usedH;
    placed.push([at.cx - w / 2, bot, at.cx + w / 2, bot + usedH]);
    return at;
  });
}
