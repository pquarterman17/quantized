// An Origin box page's colour legend and significance stars on the Statistics view, resolved LIVE against what the stage draws (F-420 to
// F-429). The page's rule is saved (`lib/statPageMarks`); whether it still says something TRUE is decided here, every draw.
//
//  LEGEND. An entry names COLUMNS, not a colour place (`Dist2Extra.legendBind`: the dataset and each plotted column's entry at import, by
//  short name, so a worksheet that deletes or moves a column keeps every other one's entry).
//  The stage colours every box by its column's OWN entry, so colour k is entry k wherever the column stands: a reversed or swapped plot
//  keeps the legend true, a dropped clip keeps it. It is drawn only while the same dataset shows and every drawn column is bound (a colour-by
//  pick or an unbound column draws none, with a notice): a legend that names the wrong data is worse than none. Its corner is the one
//  of the four that covers fewest stars and boxes (`legendCorner`), the same on screen and in the export.
//
//  STARS. A star is a statement about particular boxes at x = k on the box axis. It is drawn only while ALL of these hold, else none is
//  drawn and the note says which one failed:
//    1. the stage shows the dataset the page was imported on;
//    2. the plot has one box per channel (no group-by, no facet) and the drawn slots are exactly the saved channels, in the saved order
//       (another column, another order, a dropped column, a hidden empty level all move a slot);
//    3. every slot has data (a column that lost all its rows is not the box the star was written over);
//    4. the stage's own significance marks are off (they win: both would overprint, `starsNote` says so);
//    5. the user has not hidden them.
//  A star whose y is outside the drawn value axis is not painted (never clipped into a wrong place).

import type { AxisSlot } from "../../lib/groupAxis";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import { channelsOf, type PageBracket, type PageStar } from "../../lib/statPageMarks";
import type { StatDrawData } from "./statRender";

export interface PageMarks {
  /** One entry per colour level, in level order; null = no legend. */
  legend: { label: string; level: number }[] | null;
  stars: PageStar[];
  /** The page's brackets: drawn under the same conditions as the stars. */
  brackets: PageBracket[];
  /** Why saved stars are not drawn (a one-line notice), or null; and why a saved legend is not drawn. */
  note: string | null;
  legendNote?: string | null;
  /** The slot count the stars' x is measured on (`x = 0.5 .. n + 0.5`). */
  slots: number;
}

type Kind = Extract<StatDrawData, { mode: "box" | "violin" | "strip" }>;
const channelOf = (key: string | undefined): number => (key?.startsWith("ch:") ? Number(key.slice(3)) : NaN);

/** Each FILLED flat slot's bound entry (the box colour) and the legend, when the dataset shows and every filled slot's channel is bound;
 *  else no levels, no legend and, for a saved legend, the reason. A page without a legend binding says nothing. */
export function boundLegend(
  live: Dist2Extra, dsId: string | undefined, slots: readonly { key?: string; n: number }[], metadata?: Record<string, unknown>,
): { levels: number[] | null; legend: PageMarks["legend"]; note: string | null } {
  const b = live.legendBind;
  const labels = live.legendLabels;
  const none = (why: string | null) => ({ levels: null, legend: null, note: why && `The page's colour legend is not drawn: ${why}` });
  if (!b || !labels) return none(null);
  if (b.ds !== dsId) return none("another dataset is showing");
  const levels: number[] = [];
  const chs = channelsOf(metadata, b.cols);
  for (const s of slots) {
    if (s.n <= 0) continue;
    const at = chs.indexOf(channelOf(s.key));
    if (at < 0) return none("a drawn column is not one the page plotted");
    levels.push(b.levels[at]);
  }
  return { levels, legend: labels.map((label, level) => ({ label, level })), note: null };
}

type Corner = "upper left" | "upper right" | "lower left" | "lower right";
const CORNERS: Corner[] = ["upper left", "upper right", "lower left", "lower right"];
const EDGE = 0.012;

/** The corner of the plot where a legend of `rows` covers fewest stars and boxes (fractions of the plot; the first of the four on a tie).
 *  `domain` is the drawn value axis. Screen and export call this one function, so they put the legend in the same corner. */
export function legendCorner(d: Kind, domain: readonly [number, number] | null): Corner {
  const pm = d.pageMarks;
  if (!pm?.legend || !domain || pm.slots < 1 || !(domain[1] > domain[0])) return "upper left";
  // sized for the larger of the two drawings (the export's legend is the bigger): a corner that fits there fits on screen
  const w = Math.min(0.5, 0.09 + 0.012 * Math.max(...pm.legend.map((r) => r.label.length)));
  const h = Math.min(0.9, 0.03 + 0.11 * pm.legend.length);
  const fy = (v: number) => (v - domain[0]) / (domain[1] - domain[0]);
  // what a legend must not cover, by cost: a star 1000, a box body 10, a whisker 1
  const things: { x0: number; x1: number; y0: number; y1: number; cost: number }[] = starsOf(d).map((s) => {
    const x = (s.x - 0.5) / pm.slots;
    const y = fy(s.y);
    return { x0: x - 0.025, x1: x + 0.025, y0: s.anchor === "tc" ? y - 0.05 : y, y1: s.anchor === "tc" ? y : y + 0.05, cost: 1000 };
  });
  if (d.mode === "box" && d.boxes.length === pm.slots) {
    d.boxes.forEach((b, i) => {
      if (!Number.isFinite(b.whislo) || !Number.isFinite(b.whishi)) return;
      const x = (i + 0.5) / pm.slots;
      const top = Math.max(b.whishi, ...(b.fliers ?? []));
      const bottom = Math.min(b.whislo, ...(b.fliers ?? []));
      things.push({ x0: x - 0.02, x1: x + 0.02, y0: fy(bottom), y1: fy(top), cost: 1 });
      if (Number.isFinite(b.q1) && Number.isFinite(b.q3)) things.push({ x0: x - 0.3 / pm.slots, x1: x + 0.3 / pm.slots, y0: fy(b.q1), y1: fy(b.q3), cost: 10 });
    });
  }
  const rects: Record<Corner, { x0: number; y0: number }> = {
    "upper left": { x0: EDGE, y0: 1 - EDGE - h }, "upper right": { x0: 1 - EDGE - w, y0: 1 - EDGE - h },
    "lower left": { x0: EDGE, y0: EDGE }, "lower right": { x0: 1 - EDGE - w, y0: EDGE },
  };
  const hits = (c: Corner) => things.filter((t) => t.x0 < rects[c].x0 + w && t.x1 > rects[c].x0 && t.y0 < rects[c].y0 + h && t.y1 > rects[c].y0).reduce((n, t) => n + t.cost, 0);
  return CORNERS.reduce((best, c) => (hits(c) < hits(best) ? c : best), CORNERS[0]);
}

/** The saved stars that still hold for the drawn axis (`drawn`: its slots, `empty`: which have no data), or why not. */
export function liveStars(
  live: Dist2Extra, dsId: string | undefined, drawn: readonly Pick<AxisSlot, "key">[], empty: readonly boolean[], metadata?: Record<string, unknown>,
): { stars: PageStar[]; brackets: PageBracket[]; note: string | null } {
  const set = live.stars;
  if (!set || live.starsHidden) return { stars: [], brackets: [], note: null };
  const none = (why: string) => ({ stars: [], brackets: [], note: `Origin's significance marks are not drawn: ${why}` });
  if (dsId !== set.ds) return none("another dataset is showing");
  const chs = channelsOf(metadata, set.cols);
  const same = drawn.length === chs.length && drawn.every((s, i) => channelOf(s.key) === chs[i]);
  if (!same) return none("the columns are not the ones, in the order, they were written for");
  if (empty.some(Boolean)) return none("a column has no data");
  return { stars: set.notes, brackets: set.brackets ?? [], note: null };
}

/** The note under the plot when saved stars are on but the stage's own comparisons hide them. */
export const OVERPRINT_NOTE = "Origin's significance marks are hidden while comparisons are on";

/** The one-line notice for a settled draw: why the stars and the legend are missing, else null. A facet grid has no flat draw: its panels draw neither. */
export function starsNoteOf(d: StatDrawData | null, live: Dist2Extra, facets: boolean): string | null {
  if (facets) return live.stars && !live.starsHidden ? "Origin's significance marks are not drawn on facet panels" : null;
  if (!d || !("pageMarks" in d) || !d.pageMarks) return null;
  const stars = d.pageMarks.note ?? (d.comparisons && (d.pageMarks.stars.length || d.pageMarks.brackets.length) ? OVERPRINT_NOTE : null);
  return [stars, d.pageMarks.legendNote].filter(Boolean).join(" ") || null;
}

/** The stars the painter and the export draw: none while the stage's own comparisons are on. */
const comparing = (d: Kind) => !!d.comparisons && (d.comparisons.brackets.length > 0 || d.comparisons.letters.length > 0);
export const starsOf = (d: Kind): PageStar[] => (comparing(d) ? [] : d.pageMarks?.stars ?? []);
/** The page's brackets the painter and the export draw: none while the stage's own comparisons are on (they would overprint). */
export const bracketsOf = (d: Kind): PageBracket[] => (comparing(d) ? [] : d.pageMarks?.brackets ?? []);

/** `draw` with its page marks (legend entries, stars, the notice), or `draw` itself when the page has none. */
export function withPageMarks(
  draw: StatDrawData, live: Dist2Extra, dsId: string | undefined, legend: Pick<PageMarks, "legend" | "legendNote">,
  drawn: readonly Pick<AxisSlot, "key">[], empty: readonly boolean[], metadata?: Record<string, unknown>,
): StatDrawData {
  if (draw.mode !== "box" && draw.mode !== "violin" && draw.mode !== "strip") return draw;
  const { stars, brackets, note } = liveStars(live, dsId, drawn, empty, metadata);
  if (!legend.legend && !stars.length && !brackets.length && !note && !legend.legendNote) return draw;
  return { ...draw, pageMarks: { legend: legend.legend, legendNote: legend.legendNote, stars, brackets, note, slots: drawn.length } } as StatDrawData;
}

/** The export request's fields for a draw's page marks (`color_legend`: the entries in colour-level order; `page_stars`), only those drawn.
 *  Facet panels never carry them. The stage's own comparisons win over the stars (`starsOf`). */
export function pageMarksWire(d: StatDrawData | null, domain: readonly [number, number] | null = null): { color_legend?: string[]; legend_loc?: string; page_stars?: PageStar[]; page_brackets?: PageBracket[] } {
  if (!d || (d.mode !== "box" && d.mode !== "violin" && d.mode !== "strip") || !d.pageMarks) return {};
  const stars = starsOf(d);
  const legend = d.pageMarks.legend ? { color_legend: d.pageMarks.legend.map((r) => r.label), legend_loc: legendCorner(d, domain) } : {};
  const brackets = bracketsOf(d);
  return { ...legend, ...(stars.length ? { page_stars: stars } : {}), ...(brackets.length ? { page_brackets: brackets } : {}) };
}
