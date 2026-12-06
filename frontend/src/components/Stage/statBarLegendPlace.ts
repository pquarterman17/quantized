// Where the series legend of a statistics BAR chart stands. One decision, read by the screen painter (`drawBar`) and by the export request
// (`barLegendWire`, `legend_loc`), so the two cannot disagree: the legend keeps its upper right corner unless a note, a shape or a
// significance mark of the plot stands where it would be, then it takes the corner that covers the least (the marks first, then bars).
// A plot with nothing of the kind decides nothing: the legend is drawn as it always was and the request carries no corner.
//
// "Covers" is judged on an estimated box (the screen's legend is pixels, the figure's is points: the larger of the two): a note's box is estimated from its length,
// a bracket by its bar and arms, a letter by its text. Plot fractions: x from the left, y UP from the bottom.
import { barGeometry, barRule } from "../../lib/barGeometry";
import { mergeLim } from "../../lib/statAxisView";
import { placeOnAxis, shiftNote, shiftShape, FIGURE_MARK_ID, FIGURE_NOTE_ID, readPin } from "../../lib/statNotePin";
import { STAR_TEXT } from "../../lib/statPageMarks";
import type { Annotation, Shape } from "../../lib/types";
import { barDomain, barErrorHalf, drawMarks } from "./statDrawMarks";
import { labelRise } from "./statBarLabelRise";
import { barCaps, barOver } from "./statNoteClearCap";
import { EDGE, type Corner, type Obstacle } from "./statLegendFit";
import { keyOf } from "./statNoteFrame";
import { labelWidth } from "./statLabelMetrics";
import type { LegendObject } from "./statLegendObjects";
import type { StatDrawData } from "./statRender";

/** What a letter over a bar may be lifted by, as a share of the value axis (one line of a small plot and a gap). */
const LIFT_ALLOWANCE = 0.08;
/** The share of the value axis a written value takes over a bar's whisker (one line and its gap, with the "n=" caption). */
const VALUE_BAND = 0.1;

type Bar = Extract<StatDrawData, { mode: "bar" }>;
/** A corner of the plot, or the room reserved right of its frame. */
export type LegendSpot = Corner | "outside";

/** The corners tried, in order: the legend's own place first, so a plot with no collision keeps it. */
const ORDER: readonly Corner[] = ["upper right", "upper left", "lower right", "lower left"];

/** The estimated box of the legend of `labels` (fractions of the plot). The key is pixels (a swatch, a gap, the text, its padding): on a plot of 450 px, the
 *  smallest window the screen is judged on, that is a share wider than the points of the figure's own key. */
export function barLegendBox(labels: readonly string[]): { w: number; h: number } {
  const longest = Math.max(0, ...labels.map((t) => t.length));
  return { w: Math.min(0.5, Math.max(0.04 + 0.01 * longest, (32 + 9 * longest) / 450)), h: Math.min(0.9, 0.03 + 0.04 * labels.length) };
}

/** `draw` with the plot's notes and shapes in `legendObjects`, in the slot units of the notes layer; `draw` itself when there is nothing to avoid. */
export function withBarLegendObjects(draw: StatDrawData, annotations: readonly Annotation[], shapes: readonly Shape[]): StatDrawData {
  if (draw.mode !== "bar" || draw.showLegend === false || draw.data.seriesLabels.length < 2 || (!annotations.length && !shapes.length)) return draw;
  const keys = draw.data.groups.map((g, i) => keyOf(draw.slots?.[i]?.key, g.label)); // the notes layer's own keys: the same slots
  const onAxis = <T extends Annotation | Shape>(list: readonly T[], prefix: string, shift: (o: T, by: number) => T): T[] => [
    ...list.filter((o) => o.anchor !== "page" && !readPin(o.look) && o.id.startsWith(prefix)),
    ...placeOnAxis(list.filter((o) => o.anchor !== "page" && readPin(o.look)), keys, shift).drawn,
  ];
  const notes = onAxis(annotations.filter((a) => !(a.corner === "tc" || a.corner === "bc") || !STAR_TEXT.test(a.text.trim())), FIGURE_NOTE_ID, shiftNote);
  const marks = onAxis(shapes, FIGURE_MARK_ID, shiftShape);
  const caps = barCaps(draw, marks);
  const objects: LegendObject[] = [
    ...notes.filter((a) => Number.isFinite(a.x) && Number.isFinite(a.y)).map((a): LegendObject => ({ x: a.x, y: a.y, chars: Math.max(...a.text.split("\n").map((l) => l.length), 1), ...(barOver(a, caps) ? { up: LIFT_ALLOWANCE } : {}) })), // a letter over a bar or a line is lifted on the plot (`statNoteClearCap`): the legend avoids where it ends up
    ...marks.map((s): LegendObject => {
      const px = [s.x1, s.x2, ...(s.pts ?? []).map((p) => p[0])];
      const py = [s.y1, s.y2, ...(s.pts ?? []).map((p) => p[1])];
      return { x: Math.min(...px), y: Math.min(...py), x2: Math.max(...px), y2: Math.max(...py) };
    }),
  ];
  return objects.length ? { ...draw, legendObjects: objects, letterSrc: { notes, marks } } : draw;
}

type Weighted = Obstacle & { cost: number };

/** What the legend must not cover: the plot's notes and shapes and the comparison marks (cost 1000 each), then the bars and their whiskers
 *  (10, 1: they only rank the corners that are free of marks). `domain` is the value axis the plot is judged on. */
function obstacles(d: Bar, domain: readonly [number, number]): { marks: Weighted[]; bars: Weighted[] } {
  const n = Math.max(1, d.data.groups.length);
  const span = domain[1] - domain[0];
  const fy = (v: number) => (v - domain[0]) / span;
  const fx = (x: number) => (x - 0.5) / n;
  const marks: Weighted[] = [];
  for (const o of d.legendObjects ?? []) {
    const [x0, y0] = [fx(o.x), fy(o.y)];
    if (o.chars !== undefined) marks.push({ x0: x0 - 0.015, x1: x0 + 0.012 * o.chars + 0.01, y0: y0 - 0.03, y1: y0 + 0.04 + (o.up ?? 0), cost: 1000 });
    else marks.push({ x0: Math.min(x0, fx(o.x2 ?? o.x)) - 0.004, x1: Math.max(x0, fx(o.x2 ?? o.x)) + 0.004, y0: Math.min(y0, fy(o.y2 ?? o.y)) - 0.004, y1: Math.max(y0, fy(o.y2 ?? o.y)) + 0.004, cost: 1000 });
  }
  const c = d.comparisons;
  const slotX = (slot: number) => (slot + 0.5) / n;
  for (const l of c?.letters ?? []) marks.push({ x0: slotX(l.slot) - 0.02, x1: slotX(l.slot) + 0.02, y0: fy(l.y), y1: fy(l.y) + 0.05, cost: 1000 });
  for (const b of c?.brackets ?? []) {
    marks.push({ x0: Math.min(slotX(b.a), slotX(b.b)) - 0.01, x1: Math.max(slotX(b.a), slotX(b.b)) + 0.01, y0: fy(b.y - (b.tick ?? c?.tick ?? 0)), y1: fy(b.y) + 0.05, cost: 1000 });
  }
  const bars: Weighted[] = [];
  const m = drawMarks(d);
  const written = Object.values(m.seriesLooks ?? {}).some((l) => l.barValue);
  const rise = written ? labelRise({ ...d, comparisons: null } as Bar, domain) : null; // a value that is turned or lifted is taller than one line
  const turnedOrLifted = !!rise?.boxes.length;
  const rule = barRule(m);
  d.data.groups.forEach((g, gi) => {
    const slotW = 1 / n;
    const shape = barGeometry(g.series.length, d.stacked, rule);
    g.series.forEach((s, si) => {
      const top = d.stacked ? g.series.reduce((t, q) => t + (Number.isFinite(q.mean) ? Math.max(q.mean, 0) : 0), 0) : s.mean;
      if (!Number.isFinite(top)) return;
      const half = barErrorHalf(d, s, m);
      const box = shape[d.stacked ? 0 : si]!;
      const cx = slotX(gi) + box.offset * slotW;
      bars.push({ x0: cx - (box.width * slotW) / 2, x1: cx + (box.width * slotW) / 2, y0: fy(0), y1: fy(top), cost: 10 });
      if (Number.isFinite(half)) bars.push({ x0: cx - 0.003, x1: cx + 0.003, y0: fy(top), y1: fy(top + half), cost: 1 });
      // a value written beyond the bar's end stands over its whisker: the legend keeps off it (`lib/statBarValueRule`)
      if (m.seriesLooks?.[d.data.seriesLabels[si] ?? ""]?.barValue && !turnedOrLifted) {
        const over = Number.isFinite(half) ? half : 0;
        marks.push({ x0: cx - 0.025, x1: cx + 0.025, y0: fy(top), y1: fy(top + over) + VALUE_BAND, cost: 1000 });
      }
    });
  });
  // a value that is turned (it stands as tall as its text is long) or lifted over a taller neighbour: its own box, from the same placement the painter makes
  for (const b of rise?.boxes ?? []) marks.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, cost: 1000 });
  return { marks, bars };
}

const covered = (o: readonly Weighted[], x0: number, y0: number, w: number, h: number): number =>
  o.filter((t) => t.x0 < x0 + w && t.x1 > x0 && t.y0 < y0 + h && t.y1 > y0).reduce((s, t) => s + t.cost, 0);

/** The value axis the choice is judged on: the draw's fixed range, else the bars' own, with the page's typed range laid over it. */
export function barLegendDomain(d: Bar): [number, number] | null {
  const auto = d.view?.y ?? barDomain(d);
  const domain = d.axes?.y.lim ? mergeLim(auto, d.axes.y.lim) : auto;
  return Number.isFinite(domain[0]) && Number.isFinite(domain[1]) && domain[1] > domain[0] ? domain : null;
}

/** Where the legend stands when a note, a shape or a comparison mark is on the plot, else null (the legend stays as it always was).
 *  The upper right is kept while no mark stands there (as before); otherwise the first corner free of marks AND bars; when there is none the
 *  legend goes OUTSIDE, right of the frame (`barLegendBand` reserves the room, the export anchors it there). `domain` is `barLegendDomain(d)`. */
export function barLegendCorner(d: Bar, domain: readonly [number, number] | null = barLegendDomain(d)): LegendSpot | null {
  if (!domain || d.showLegend === false || d.data.seriesLabels.length < 2) return null;
  const written = Object.values(drawMarks(d).seriesLooks ?? {}).some((l) => l.barValue);
  if (!d.legendObjects?.length && !d.comparisons?.letters.length && !d.comparisons?.brackets.length && !written) return null;
  const { w, h } = barLegendBox(d.data.seriesLabels);
  const spot: Record<Corner, [number, number]> = {
    "upper left": [EDGE, 1 - EDGE - h], "upper right": [1 - EDGE - w, 1 - EDGE - h], "lower left": [EDGE, EDGE], "lower right": [1 - EDGE - w, EDGE],
  };
  const { marks, bars } = obstacles(d, domain);
  const hitMarks = (c: Corner) => covered(marks, spot[c][0], spot[c][1], w, h) > 0;
  const hitBars = (c: Corner) => covered(bars, spot[c][0], spot[c][1], w, h) > 0;
  if (!hitMarks("upper right")) return "upper right";
  return ORDER.find((c) => !hitMarks(c) && !hitBars(c)) ?? "outside";
}

/** The pixels the layout takes right of the frame for a legend that goes outside (0 for any other place). One estimate for the screen's layout. */
export function barLegendBand(d: StatDrawData | null): number {
  if (!d || d.mode !== "bar" || barLegendCorner(d) !== "outside") return 0;
  const widest = Math.max(0, ...d.data.seriesLabels.map((t) => labelWidth(t)));
  return Math.round(16 + 10 + 6 + 1.3 * widest + 12);
}

/** The export request's `legend_loc` for `draw`: the corner chosen above, or nothing. */
export function barLegendWire(draw: StatDrawData | null): { legend_loc?: LegendSpot } {
  if (!draw || draw.mode !== "bar") return {};
  const corner = barLegendCorner(draw);
  return corner ? { legend_loc: corner } : {};
}
