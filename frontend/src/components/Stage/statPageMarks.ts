// An Origin box page's colour legend and significance stars on the Statistics view, resolved LIVE against what the stage draws (F-420 to
// F-429). The page's rule is saved (`lib/statPageMarks`); whether it still says something TRUE is decided here, every draw.
//
//  LEGEND. Entry k names colour k. It is drawn only while the colours come from the page's own sub-groups (`statLiveText`: no colour-by
//  pick) and every run of equal comments has exactly as many plotted columns as the page has entries, so colour k is entry k in every
//  group. A dropped, added or reversed column that breaks the runs draws no legend: a legend that names the wrong colour is worse than none.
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
import type { PageStar } from "../../lib/statPageMarks";
import type { StatDrawData } from "./statRender";

export interface PageMarks {
  /** One entry per colour level, in level order; null = no legend. */
  legend: { label: string; level: number }[] | null;
  stars: PageStar[];
  /** Why saved stars are not drawn (a one-line notice), or null. */
  note: string | null;
  /** The slot count the stars' x is measured on (`x = 0.5 .. n + 0.5`). */
  slots: number;
}

type Kind = Extract<StatDrawData, { mode: "box" | "violin" | "strip" }>;
const channelOf = (key: string | undefined): number => (key?.startsWith("ch:") ? Number(key.slice(3)) : NaN);

/** The legend entries when the colour places are exactly 0 .. L-1 repeating and END on L-1 (every run has L plotted columns, the last too). */
export function pageLegend(labels: readonly string[] | undefined, places: readonly number[]): PageMarks["legend"] {
  const n = labels?.length ?? 0;
  if (!labels || n < 2 || !places.length || places.length % n !== 0 || !places.every((p, i) => p === i % n)) return null;
  return labels.map((label, level) => ({ label, level }));
}

/** The saved stars that still hold for the drawn axis (`drawn`: its slots, `empty`: which have no data), or why not. */
export function liveStars(
  live: Dist2Extra, dsId: string | undefined, drawn: readonly Pick<AxisSlot, "key">[], empty: readonly boolean[],
): { stars: PageStar[]; note: string | null } {
  const set = live.stars;
  if (!set || live.starsHidden) return { stars: [], note: null };
  const none = (why: string) => ({ stars: [], note: `Origin's significance marks are not drawn: ${why}` });
  if (dsId !== set.ds) return none("another dataset is showing");
  const same = drawn.length === set.chs.length && drawn.every((s, i) => channelOf(s.key) === set.chs[i]);
  if (!same) return none("the columns are not the ones, in the order, they were written for");
  if (empty.some(Boolean)) return none("a column has no data");
  return { stars: set.notes, note: null };
}

/** The note under the plot when saved stars are on but the stage's own comparisons hide them. */
export const OVERPRINT_NOTE = "Origin's significance marks are hidden while comparisons are on";

/** The stars' one-line notice for a settled draw: why they are missing, else null. A facet grid has no flat draw: its panels draw none. */
export function starsNoteOf(d: StatDrawData | null, live: Dist2Extra, facets: boolean): string | null {
  if (facets) return live.stars && !live.starsHidden ? "Origin's significance marks are not drawn on facet panels" : null;
  if (!d || !("pageMarks" in d) || !d.pageMarks) return null;
  return d.pageMarks.note ?? (d.comparisons && d.pageMarks.stars.length ? OVERPRINT_NOTE : null);
}

/** The stars the painter and the export draw: none while the stage's own comparisons are on. */
export const starsOf = (d: Kind): PageStar[] => (d.comparisons && (d.comparisons.brackets.length || d.comparisons.letters.length) ? [] : d.pageMarks?.stars ?? []);

/** `draw` with its page marks (legend entries, stars, the notice), or `draw` itself when the page has none. */
export function withPageMarks(
  draw: StatDrawData, live: Dist2Extra, dsId: string | undefined, places: readonly number[] | null,
  drawn: readonly Pick<AxisSlot, "key">[], empty: readonly boolean[],
): StatDrawData {
  if (draw.mode !== "box" && draw.mode !== "violin" && draw.mode !== "strip") return draw;
  const legend = places ? pageLegend(live.legendLabels, places) : null;
  const { stars, note } = liveStars(live, dsId, drawn, empty);
  if (!legend && !stars.length && !note) return draw;
  return { ...draw, pageMarks: { legend, stars, note, slots: drawn.length } } as StatDrawData;
}

/** The export request's fields for a draw's page marks (`color_legend`: the entries in colour-level order; `page_stars`), only those drawn.
 *  Facet panels never carry them. The stage's own comparisons win over the stars (`starsOf`). */
export function pageMarksWire(d: StatDrawData | null): { color_legend?: string[]; page_stars?: PageStar[] } {
  if (!d || (d.mode !== "box" && d.mode !== "violin" && d.mode !== "strip") || !d.pageMarks) return {};
  const stars = starsOf(d);
  return { ...(d.pageMarks.legend ? { color_legend: d.pageMarks.legend.map((r) => r.label) } : {}), ...(stars.length ? { page_stars: stars } : {}) };
}
