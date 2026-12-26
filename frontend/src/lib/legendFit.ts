// How a legend box that keeps a place is fitted: the rule of every legend that is not automatic, as the export has it
// (calc/figure_legend_placed.fit_placed). The box is always whole on its region. Too tall or too wide for it, it is laid out in other
// columns, then its text is made smaller, and only then may it cover the plot's marks. Never a number, title or label while a spot is
// free of them (lib/legendSpot). Pure: the caller measures the box and draws the answer (lib/legendSettle).

import { freeSpot, type Box } from "./legendSpot";

/** The text sizes tried, as shares of the legend's own. */
export const STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4] as const;

export interface Room {
  region: Box;
  texts: readonly Box[];
  /** The plot area, for a box that stands outside it. */
  plots?: readonly Box[];
  gap?: number;
  /** Clear of the plot area whatever it wants: a place the app chose. */
  aside?: boolean;
  /** Where a box larger than `region` at the smallest text stands instead: over the marks, clear of these texts. */
  beyond?: { region: Box; texts: readonly Box[] };
}

export interface Fit {
  columns: number;
  scale: number;
  /** Where its top left stands. */
  x: number;
  y: number;
  /** What it had to cover: 0 nothing, 1 the plot's marks, 2 a text (`freeSpot`). */
  covers: 0 | 1 | 2;
}

/** The column counts worth a try for `rows` rows: the `stated` one first, then fewer, then more (of the greater ones with the same
 *  number of lines the first), as far as a box of one measured row and column says they may fit `most`. */
export function columnCounts(rows: number, stated: number, now: readonly [number, number], most: readonly [number, number]): number[] {
  const n = Math.max(1, rows), at = Math.max(1, Math.min(stated, n));
  const lines = (c: number) => Math.ceil(n / c);
  const col = now[0] / at, row = now[1] / lines(at);
  const out: number[] = [];
  for (const c of [...Array.from({ length: at }, (_, k) => at - k), ...Array.from({ length: n - at }, (_, k) => at + 1 + k)]) {
    if (c > at && out.some((d) => d > at && lines(d) === lines(c))) continue;
    if (col * c <= 1.1 * most[0] && row * lines(c) <= 1.1 * most[1]) out.push(c);
  }
  return out.slice(0, 6);
}

/** Fit a box of `rows` rows in `room`. `at(columns, scale)` lays it out so and gives where it would then stand and its size,
 *  `[x, y, width, height]`; `least` is the smallest share of its text size. */
export function fitBox(at: (columns: number, scale: number) => readonly [number, number, number, number], rows: number, stated: number, room: Room, least = 0): Fit {
  const most = [room.region[2] - room.region[0], room.region[3] - room.region[1]] as const;
  let best: Fit | null = null;
  let last = 1;
  for (const step of STEPS) {
    last = Math.max(step, Math.min(least, 1));
    const own = at(stated, last);
    for (const columns of columnCounts(rows, stated, [own[2], own[3]], most)) {
      const [x0, y0, w, h] = columns === stated ? own : at(columns, last);
      if (w > most[0] + 0.5 || h > most[1] + 0.5) continue;
      const [x, y, covers] = freeSpot([x0, y0], [w, h], room.region, room.texts, room.plots, room.gap, room.aside);
      const fit: Fit = { columns, scale: last, x, y, covers };
      if (covers === 0) return fit;
      if (!best || covers < best.covers || (covers === best.covers && last < best.scale)) best = fit;
    }
    if (last <= least) break; // as small as it gets
  }
  if (best) return best;
  // larger than its region at the smallest text: over the marks, in the columns that run over the region least and cover no text
  const { region, texts } = room.beyond ?? room;
  const size = [region[2] - region[0], region[3] - region[1]];
  let rankOf: [number, number, number] = [3, Infinity, Infinity];
  for (let columns = 1; columns <= Math.max(1, rows); columns++) {
    const [x0, y0, w, h] = at(columns, last);
    const [x, y, covers] = freeSpot([x0, y0], [w, h], region, texts, [], room.gap);
    const rank: [number, number, number] = [covers === 2 ? 2 : 1, Math.max(1, w / size[0]!, h / size[1]!), Math.max(w / most[0], h / most[1])];
    const k = rank.findIndex((v, i) => Math.abs(v - rankOf[i]!) > 1e-6);
    if (!best || (k >= 0 && rank[k]! < rankOf[k]!)) [best, rankOf] = [{ columns, scale: last, x, y, covers: covers === 2 ? 2 : 1 }, rank];
  }
  return best!;
}

/** How far (px) a box put somewhere by hand steps off a text before another layout of it is tried. */
export const NEAR = 48;
const SMALLER = 1200; // px of way a full step to no text is worth: 10 % smaller text for 120 px
const OTHER = 40; // and another column count

/** Fit a box the person put somewhere, in `region` and off `texts`: as it is wherever it covers no text, over the plot's marks too, for
 *  those are the person's choice; as it is, one short step aside, when it would cover one; else in the columns and text size with the
 *  shortest way from where it was put to a clear spot. Null when no layout has a clear spot. `leave`: a spot
 *  (its top left) that is no answer, for the person is dragging the box away from it. The export's `figure_legend_placed.fit_hand`. */
export function fitNear(at: (columns: number, scale: number) => readonly [number, number, number, number], rows: number, stated: number, region: Box, texts: readonly Box[], gap: number, least = 0, leave?: readonly [number, number]): Fit | null {
  const most = [region[2] - region[0], region[3] - region[1]] as const;
  let best: Fit | null = null, short = Infinity;
  for (const step of STEPS) {
    const scale = Math.max(step, Math.min(least, 1));
    if (SMALLER * (1 - scale) >= short) break; // no way is short enough to pay for smaller text
    const own = at(stated, scale);
    const counts = columnCounts(rows, stated, [own[2], own[3]], most);
    for (const columns of counts.includes(stated) ? counts : [stated, ...counts]) {
      const [x0, y0, w, h] = columns === stated ? own : at(columns, scale);
      if (w > most[0] + 0.5 || h > most[1] + 0.5) continue;
      const from = [Math.max(region[0], Math.min(x0, region[2] - w)), Math.max(region[1], Math.min(y0, region[3] - h))] as const;
      const [x, y, covers] = freeSpot(from, [w, h], region, texts, [], gap);
      if (covers === 2 || (leave && Math.hypot(x - leave[0], y - leave[1]) < 8)) continue;
      const way = Math.hypot(x - from[0], y - from[1]); // off the texts: coming back onto the stage is no choice of the box as it is
      const cost = Math.hypot(x - x0, y - y0) + SMALLER * (1 - scale) + (columns === stated ? 0 : OTHER);
      if (columns === stated && scale === 1 && way <= NEAR) return { columns, scale, x, y, covers: 0 };
      if (cost < short) [best, short] = [{ columns, scale, x, y, covers: 0 }, cost];
    }
    if (scale <= least) break;
  }
  return best;
}
