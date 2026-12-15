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

import { joinSentences } from "../../lib/joinSentences";
import type { AxisSlot } from "../../lib/groupAxis";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import { fitLegend, leastCovered, outsideRowsPx, type Corner, type LegendPlace, type Obstacle } from "./statLegendFit";
import { channelsOf, type PageBracket, type PageStar } from "../../lib/statPageMarks";
import { labelWidth } from "./statLabelMetrics";
import { clearBracketArms } from "./statArmClear";
import { boxValueDomain, comparisonExtent, drawMarks, stripValueDomain } from "./statDrawMarks";
import { fillsWire } from "./statLegendFills";
import type { LegendObject } from "./statLegendObjects";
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
  /** Origin's place for the legend (its top-left, data units on the box axis), only while the drawn boxes are the ones it was written for. */
  legendAt?: { x: number; y: number } | null;
  /** The plot's notes and shapes the legend must not cover (`statLegendObjects`), in the plot's units; absent = none. */
  objects?: LegendObject[];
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

/** What a legend must not cover, as plot fractions: each star's text, each bracket's arms and bar, each box's body and whiskers (a box
 *  page only); `cost` ranks them for `legendCorner` (a star or bracket 1000, a box body 10, a whisker 1). */
function legendObstacles(d: Kind, domain: readonly [number, number]): (Obstacle & { cost: number })[] {
  const pm = d.pageMarks;
  const slots = pm?.slots ?? 0;
  const fy = (v: number) => (v - domain[0]) / (domain[1] - domain[0]);
  const fx = (x: number) => (x - 0.5) / slots;
  const out: (Obstacle & { cost: number })[] = starsOf(d).map((s) => {
    const x = fx(s.x);
    const y = fy(s.y);
    return { x0: x - 0.025, x1: x + 0.025, y0: s.anchor === "tc" ? y - 0.05 : y, y1: s.anchor === "tc" ? y : y + 0.05, cost: 1000 };
  });
  for (const b of bracketsOf(d)) {
    const [a, c] = [fx(Math.min(b.x1, b.x2)), fx(Math.max(b.x1, b.x2))];
    out.push({ x0: a, x1: c, y0: fy(b.bar) - 0.006, y1: fy(b.bar) + 0.006, cost: 1000 });
    for (const [x, y] of [[b.x1, b.y1], [b.x2, b.y2]]) out.push({ x0: fx(x) - 0.004, x1: fx(x) + 0.004, y0: Math.min(fy(y), fy(b.bar)), y1: Math.max(fy(y), fy(b.bar)), cost: 1000 });
  }
  // a note's box is estimated from its length (our text is larger than Origin's), a shape's is its bounding box; both rank with the stars
  for (const o of pm?.objects ?? []) {
    const [x0, y0] = [fx(o.x), fy(o.y)];
    if (o.chars !== undefined) out.push({ x0, x1: x0 + 0.012 * o.chars + 0.01, y0: y0 - 0.03, y1: y0 + 0.03, cost: 1000 });
    else out.push({ x0: Math.min(x0, fx(o.x2 ?? o.x)) - 0.004, x1: Math.max(x0, fx(o.x2 ?? o.x)) + 0.004, y0: Math.min(y0, fy(o.y2 ?? o.y)) - 0.004, y1: Math.max(y0, fy(o.y2 ?? o.y)) + 0.004, cost: 1000 });
  }
  if (d.mode === "box" && d.boxes.length === slots) {
    d.boxes.forEach((b, i) => {
      if (!Number.isFinite(b.whislo) || !Number.isFinite(b.whishi)) return;
      const x = (i + 0.5) / slots;
      const top = Math.max(b.whishi, ...(b.fliers ?? []));
      const bottom = Math.min(b.whislo, ...(b.fliers ?? []));
      out.push({ x0: x - 0.02, x1: x + 0.02, y0: fy(bottom), y1: fy(top), cost: 1 });
      if (Number.isFinite(b.q1) && Number.isFinite(b.q3)) out.push({ x0: x - 0.3 / slots, x1: x + 0.3 / slots, y0: fy(b.q1), y1: fy(b.q3), cost: 10 });
    });
  }
  return out;
}

const legendLabels = (d: Kind): string[] => (d.pageMarks?.legend ?? []).map((r) => r.label);
const legendReady = (d: Kind, domain: readonly [number, number] | null): domain is readonly [number, number] =>
  !!d.pageMarks?.legend && !!domain && d.pageMarks.slots >= 1 && domain[1] > domain[0];

/** The corner of the plot where a legend covers least (the first of the four on a tie). `domain` is the drawn value axis. */
export function legendCorner(d: Kind, domain: readonly [number, number] | null): Corner {
  return legendReady(d, domain) ? leastCovered(legendLabels(d), legendObstacles(d, domain)) : "upper left";
}

/** WHERE the legend goes: Origin's own place, a free corner, or outside the plot (`statLegendFit`). Screen layout, screen painter and export
 *  all call this with the same `domain` (`legendDomain`), so they cannot disagree. */
export function legendPlace(d: Kind, domain: readonly [number, number] | null): LegendPlace {
  if (!legendReady(d, domain)) return { loc: "upper left" };
  const pm = d.pageMarks;
  const at = pm?.legendAt;
  const spot = at ? { fx: (at.x - 0.5) / pm.slots, fy: (at.y - domain[0]) / (domain[1] - domain[0]), x: at.x, y: at.y } : null;
  return fitLegend(legendLabels(d), legendObstacles(d, domain), spot);
}

/** The value axis the legend's place is judged on: the canvas's own range (the export posts the same, `canvasYDomain`), null where none is known. */
export function legendDomain(d: StatDrawData | null): [number, number] | null {
  if (!d) return null;
  if ((d.mode === "box" || d.mode === "violin") && d.view?.y) return d.view.y;
  if (d.mode === "box") return boxValueDomain(d.boxes, drawMarks(d), comparisonExtent(d));
  return d.mode === "strip" ? stripValueDomain(d) : null;
}

/** The row pitch and padding of a legend placed outside the plot (fixed: the layout is computed outside a paint, where no legend font is held). */
export const OUTSIDE_ROW = 16;
/** The rows a legend of text size `px` that goes outside the plot takes on a plot `plotW` px wide (`outsideRowsPx`), or 0 for any other place or plot. */
export function legendOutsideRows(d: StatDrawData | null, plotW: number, px = 11): number {
  if (!d || (d.mode !== "box" && d.mode !== "violin" && d.mode !== "strip") || !d.pageMarks?.legend || d.showLegend === false) return 0;
  return legendPlace(d, legendDomain(d)).loc === "outside" ? outsideRowsPx(legendLabels(d), plotW, labelWidth, px) : 0;
}
/** The pixels the layout reserves above a plot `plotW` px wide for a legend that goes outside it (0 for any other place or plot). */
export const legendBand = (d: StatDrawData | null, plotW: number, px = 11): number => {
  const rows = legendOutsideRows(d, plotW, px);
  return rows ? rows * OUTSIDE_ROW + 8 : 0;
};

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
  return joinSentences([stars, d.pageMarks.legendNote]);
}

/** The stars the painter and the export draw: none while the stage's own comparisons are on. */
const comparing = (d: Kind) => !!d.comparisons && (d.comparisons.brackets.length > 0 || d.comparisons.letters.length > 0);
export const starsOf = (d: Kind): PageStar[] => (comparing(d) ? [] : d.pageMarks?.stars ?? []);
/** The page's brackets the painter and the export draw: none while the stage's own comparisons are on (they would overprint). */
export const bracketsOf = (d: Kind): PageBracket[] => (comparing(d) || !d.pageMarks?.brackets.length ? [] : clearBracketArms(d.pageMarks.brackets, d.mode === "box" && d.boxes.length === d.pageMarks.slots ? d.boxes : [], legendDomain(d))); // arms stop clear of the caps (`statArmClear`)

/** `draw` with its page marks (legend entries, stars, the notice), or `draw` itself when the page has none. */
export function withPageMarks(
  draw: StatDrawData, live: Dist2Extra, dsId: string | undefined, legend: Pick<PageMarks, "legend" | "legendNote">,
  drawn: readonly Pick<AxisSlot, "key">[], empty: readonly boolean[], metadata?: Record<string, unknown>,
): StatDrawData {
  if (draw.mode !== "box" && draw.mode !== "violin" && draw.mode !== "strip") return draw;
  const { stars, brackets, note } = liveStars(live, dsId, drawn, empty, metadata);
  if (!legend.legend && !stars.length && !brackets.length && !note && !legend.legendNote) return draw;
  // Origin's place for the legend means something only on the axis it was written for: the same columns, in order, every box with data
  const b = live.legendBind;
  const chs = b && b.ds === dsId && b.at ? channelsOf(metadata, b.cols) : [];
  const same = chs.length === drawn.length && drawn.every((s, i) => channelOf(s.key) === chs[i]) && !empty.some(Boolean);
  const legendAt = legend.legend && same ? b?.at ?? null : null;
  return { ...draw, pageMarks: { legend: legend.legend, legendNote: legend.legendNote, legendAt, stars, brackets, note, slots: drawn.length } } as StatDrawData;
}

/** The export request's fields for a draw's page marks (`color_legend`: the entries in colour-level order; `page_stars`), only those drawn.
 *  Facet panels never carry them. The stage's own comparisons win over the stars (`starsOf`). */
export function pageMarksWire(d: StatDrawData | null, domain: readonly [number, number] | null = null): {
  color_legend?: string[]; color_legend_fills?: (string | null)[]; legend_loc?: string; legend_at?: { x: number; y: number }; legend_rows?: number; page_stars?: PageStar[]; page_brackets?: PageBracket[];
} {
  if (!d || (d.mode !== "box" && d.mode !== "violin" && d.mode !== "strip") || !d.pageMarks) return {};
  const stars = starsOf(d);
  const place = legendPlace(d, domain);
  const legend = d.pageMarks.legend ? {
    color_legend: d.pageMarks.legend.map((r) => r.label), ...fillsWire(d), legend_loc: place.loc, ...(place.at ? { legend_at: place.at } : {}), ...(place.rows ? { legend_rows: place.rows } : {}),
  } : {};
  const brackets = bracketsOf(d);
  return { ...legend, ...(stars.length ? { page_stars: stars } : {}), ...(brackets.length ? { page_brackets: brackets } : {}) };
}
