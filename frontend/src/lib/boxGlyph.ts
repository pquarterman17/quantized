// The outline of one box glyph, in data units (x in slot units, y in the value axis' units), for the four box styles. ONE function for the
// screen painter (`Stage/statBoxLookPaint.ts`, which maps it to pixels), the double-click hit test (`Stage/statBoxHit.ts`) and, through
// the fixture `tests/fixtures/wire/box_glyph.json`, the export's twin `calc/figure_box_glyph.py`.
//
//  - box: the quartile rectangle, the median across it.
//  - diamond: the quartile box drawn as a diamond, widest at the median, the median across it.
//  - ibeam (I-shaped): no rectangle; a stem from Q1 to Q3 with a bar of the box's width at each end, the median across the box width.
//  - notched: matplotlib's own notched polygon: the notch is median +- 1.57 x IQR / sqrt(n); where it leaves the quartiles the polygon
//    folds over itself, as matplotlib draws it (never clamped). The median is drawn across the notch's tips (a quarter of the box width
//    to each side of the centre), as matplotlib does.
//  - none: Origin's "no box" (BoxStyle 0): no body and no median line, the whisker stem runs unbroken from one end to the other, caps on it.
//  - dots: Origin's dots-only box type: nothing but the points and marks (no body, median, whiskers or caps).
// The whiskers run from the quartile to the whisker end; a cap is a line across the whisker end, `cap` percent of the half box width.

export const BOX_STYLES = ["box", "ibeam", "diamond", "notched", "none", "dots"] as const;
export type BoxStyle = (typeof BOX_STYLES)[number];

export interface GlyphStat {
  q1: number;
  q3: number;
  median: number;
  whislo: number;
  whishi: number;
  n: number;
}
export type Pt = [number, number];
export interface Glyph {
  /** The closed outline of the body, or null for an I-shaped, bare or dots-only box. */
  body: Pt[] | null;
  /** The stem and bars of an I-shaped box (stroked in the border colour). */
  ibeam: Pt[][];
  /** The median line; empty for a bare or dots-only box. */
  median: Pt[];
  whiskers: Pt[][];
  caps: Pt[][];
}

/** The half width of the notch around the median: 1.57 x IQR / sqrt(n). */
export const notchHalf = (s: Pick<GlyphStat, "q1" | "q3" | "n">): number => (1.57 * (s.q3 - s.q1)) / Math.sqrt(Math.max(1, s.n));

/** Does the notch of this box leave the quartiles (so that the outline folds)? */
export const notchFolds = (s: GlyphStat): boolean => notchHalf(s) > Math.min(s.median - s.q1, s.q3 - s.median) + 1e-12;

/** The glyph of one box centred on `cx` with half width `hw`; `cap` is the cap length in percent of `hw`. */
export function boxGlyph(s: GlyphStat, cx: number, hw: number, style: BoxStyle, cap: number): Glyph {
  const l = cx - hw;
  const r = cx + hw;
  const c = (cap / 100) * hw;
  const m = s.median;
  const whiskers: Pt[][] = [[[cx, s.whislo], [cx, s.q1]], [[cx, s.q3], [cx, s.whishi]]];
  const caps: Pt[][] = c > 0 ? [[[cx - c, s.whislo], [cx + c, s.whislo]], [[cx - c, s.whishi], [cx + c, s.whishi]]] : [];
  if (style === "dots") return { body: null, ibeam: [], median: [], whiskers: [], caps: [] };
  let body: Pt[] | null = [[l, s.q1], [r, s.q1], [r, s.q3], [l, s.q3]];
  let ibeam: Pt[][] = [];
  let median: Pt[] = [[l, m], [r, m]];
  if (style === "none") return { body: null, ibeam: [], median: [], whiskers: [[[cx, s.whislo], [cx, s.whishi]]], caps };
  if (style === "diamond") body = [[cx, s.q1], [r, m], [cx, s.q3], [l, m]];
  else if (style === "ibeam") {
    body = null;
    ibeam = [[[cx, s.q1], [cx, s.q3]], [[l, s.q1], [r, s.q1]], [[l, s.q3], [r, s.q3]]];
  } else if (style === "notched") {
    const h = notchHalf(s);
    const [lo, hi] = [m - h, m + h];
    const [nl, nr] = [cx - hw / 2, cx + hw / 2];
    body = [[l, s.q1], [r, s.q1], [r, lo], [nr, m], [r, hi], [r, s.q3], [l, s.q3], [l, hi], [nl, m], [l, lo]];
    median = [[nl, m], [nr, m]];
  }
  return { body, ibeam, median, whiskers, caps };
}
