// Where an Origin box page's colour legend goes: ONE decision, made from the plot's fractions, that the screen painter, the plot's layout
// and the export request all read (`legend_loc`, `legend_at`, `legend_rows` on the wire; `tests/fixtures/wire/stat_legend_place.json`).
//
// The legend must never hide data or marks, so the candidates are tried in order and the first one that covers NOTHING wins:
//   1. Origin's own place (`at`, the legend box's top-left in data units), when the whole box lies inside the plot;
//   2. the four corners, upper left first;
//   3. outside: above the plot, over the `n=` captions, in one row (two when the entries do not fit one), the space reserved by
//      the layout on screen (`plotRect`) and in the export (the legend sits above the axes, the layout makes room).
// "Covers" is judged on an estimated box (our text is larger than Origin's): a star, a bracket, a box body or a whisker under it counts.

export type Corner = "upper left" | "upper right" | "lower left" | "lower right";
export const CORNERS: readonly Corner[] = ["upper left", "upper right", "lower left", "lower right"];
export type LegendPlace = { loc: Corner | "at" | "outside"; at?: { x: number; y: number }; rows?: 1 | 2 };
/** A thing the legend must not cover, in plot fractions (x from the left, y UP from the bottom). */
export type Obstacle = { x0: number; x1: number; y0: number; y1: number };

export const EDGE = 0.012;
/** The estimated box of a legend of `labels` stacked (fractions of the plot). */
export function legendBox(labels: readonly string[]): { w: number; h: number } {
  const longest = Math.max(0, ...labels.map((t) => t.length));
  return { w: Math.min(0.5, 0.09 + 0.012 * longest), h: Math.min(0.9, 0.035 + 0.075 * labels.length) };
}

/** One row of every entry side by side when that fits the plot's width, else two. */
export function outsideRows(labels: readonly string[]): 1 | 2 {
  const total = labels.reduce((n, t) => n + 0.05 + 0.012 * t.length, 0);
  return total <= 0.95 ? 1 : 2;
}

/** On screen the legend that goes outside fits the plot's PIXEL width: every entry as wide as the widest, as many columns as fit (at least
 *  one), the rest in rows. The export's `legend_rows` is the same rule on its own estimate of the figure's width. */
export const SWATCH_PX = 12;
/** An entry is the swatch (4 px in), 4 px, the text, then a gap before the next entry: the frame and the neighbour both clear the text. */
const ENTRY_LEAD = 20;
const ENTRY_GAP = 16;
/** `widthOf(t)`: the text's width at 10 px (`labelWidth`), scaled to the legend's own size `px` (11 = the painters' own). */
export function entryWidthPx(labels: readonly string[], widthOf: (t: string) => number, px = 11): number {
  return ENTRY_LEAD + Math.max(0, ...labels.map((t) => (widthOf(t) * px) / 10)) + ENTRY_GAP;
}
export function outsideRowsPx(labels: readonly string[], plotW: number, widthOf: (t: string) => number, px = 11): number {
  const cols = Math.max(1, Math.min(labels.length, Math.floor(plotW / entryWidthPx(labels, widthOf, px))));
  return Math.ceil(labels.length / cols);
}

const cornerSpots = (w: number, h: number): Record<Corner, [number, number]> => ({
  "upper left": [EDGE, 1 - EDGE - h], "upper right": [1 - EDGE - w, 1 - EDGE - h], "lower left": [EDGE, EDGE], "lower right": [1 - EDGE - w, EDGE],
});

const hits = (o: readonly Obstacle[], x0: number, y0: number, w: number, h: number): number =>
  o.filter((t) => t.x0 < x0 + w && t.x1 > x0 && t.y0 < y0 + h && t.y1 > y0).length;

/** The first of Origin's place, the four corners and "outside" that covers nothing. `at`: the box's top-left as plot fractions
 *  (x from the left, y up from the bottom) with its data-unit original, or null. A plot with no obstacle at all keeps the upper left. */
export function fitLegend(
  labels: readonly string[], obstacles: readonly Obstacle[], at: { fx: number; fy: number; x: number; y: number } | null,
): LegendPlace {
  const { w, h } = legendBox(labels);
  if (at && at.fx >= 0 && at.fy <= 1 && at.fx + w <= 1 && at.fy - h >= 0 && !hits(obstacles, at.fx, at.fy - h, w, h)) {
    return { loc: "at", at: { x: at.x, y: at.y } };
  }
  const spots = cornerSpots(w, h);
  const free = CORNERS.find((c) => !hits(obstacles, spots[c][0], spots[c][1], w, h));
  return free ? { loc: free } : { loc: "outside", rows: outsideRows(labels) };
}

/** The corner covering the least (the first on a tie): the legend's corner before there was an outside. */
export function leastCovered(labels: readonly string[], weighted: readonly (Obstacle & { cost: number })[]): Corner {
  const { w, h } = legendBox(labels);
  const spots = cornerSpots(w, h);
  const cost = (c: Corner) => weighted.filter((t) => t.x0 < spots[c][0] + w && t.x1 > spots[c][0] && t.y0 < spots[c][1] + h && t.y1 > spots[c][1]).reduce((n, t) => n + t.cost, 0);
  return CORNERS.reduce((best, c) => (cost(c) < cost(best) ? c : best), CORNERS[0]);
}
