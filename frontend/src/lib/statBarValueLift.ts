// Where every value of a statistics bar chart goes once the bars are laid out: the turn, the place beside its own bar, and the lift over a
// taller neighbour. ONE pure rule the painter (`components/Stage/statBarValuePaint`, real pixels), the letter and bracket layout
// (`statCompareLayout`, a reference plot) and the export (`calc/figure_stat_bar_values.place_labels`) read; the cases are
// `tests/fixtures/wire/stat_bar_values.json` ("labels"). Lengths are points; `up` runs from the plot's floor, `across` from its left edge.
//
//  * A label wider than its bar is TURNED a quarter turn (Origin does), before anything is lifted: a turned label is `size` wide, so it
//    needs far less room over the bar beside it. A label the user turned stays turned. One ORIENTATION PER SERIES: when any label of a
//    series turns, every label of that series turns (`settleSeriesTurn`), so the bars of one series never read in mixed directions.
//    A turned label with no room beyond the bar's end is written inside the bar's end instead (still turned; a bar thinner than the text's height still shows it), else left out.
//  * A label that stands beyond the end and still meets a taller neighbour (its bar, whisker, "n=" caption or written value) is lifted
//    over it by `GAP_PT`; with no room left over the neighbour it is left out.
import { placeStatLabel, liftOver, type Neighbour } from "./statBarValueRule";

export interface LabelAsk {
  position: "outside" | "inside" | "centre" | "foot";
  /** Width of the written text when level (points) and its height (the font size). */
  textW: number;
  size: number;
  turn: boolean;
}

/** One bar: where it stands across, where it starts over the floor, and how far it reaches (see `BarReach`). `ask` is null when it writes nothing. */
export interface LabelBar {
  /** The series the bar belongs to (default 0): its labels share one orientation. */
  series?: number;
  lo: number;
  hi: number;
  baseUp: number;
  dir: 1 | -1;
  end: number;
  out: number;
  inner: number;
  edge: number;
  ask: LabelAsk | null;
}

export interface PlacedLabel {
  at: number;
  side: -1 | 0 | 1;
  turn: boolean;
  along: number;
  across: number;
  /** Over the floor: the top of everything over this bar once the label is written. */
  top: number;
}

const extent = (a: LabelAsk, turn: boolean) => (turn ? { along: a.textW, across: a.size } : { along: a.size, across: a.textW });

/** The turn a label takes against a bar `width` wide: the user's, or a quarter turn when level it would be wider than the bar. */
export const turnsToFit = (turn: boolean, textW: number, width: number): boolean => turn || textW > width;

/** The place of one label before any lift: turned to fit its bar when wider than it (or when its series turns), inside the bar's end when the turned one has no room beyond it. */
function first(b: LabelBar, a: LabelAsk): { at: number; side: -1 | 0 | 1; turn: boolean; along: number; across: number } | null {
  const width = b.hi - b.lo;
  const turn = turnsToFit(a.turn, a.textW, width);
  const { along, across } = extent(a, turn);
  const reach = { end: b.end, out: b.out, inner: b.inner, edge: b.edge, width };
  const p = placeStatLabel(a.position, reach, along, across) ?? (turn && a.position === "outside" ? placeStatLabel("inside", { ...reach, width: Infinity }, along, across) : null);
  return p ? { ...p, turn, along, across } : null;
}

/** `bars` with every label of a series turned when any label of it must turn (wider than its bar): one orientation per series. */
export function settleSeriesTurn(bars: readonly LabelBar[]): LabelBar[] {
  const turned = new Set<number>();
  for (const b of bars) if (b.ask && turnsToFit(b.ask.turn, b.ask.textW, b.hi - b.lo)) turned.add(b.series ?? 0);
  return bars.map((b) => (b.ask && turned.has(b.series ?? 0) && !b.ask.turn ? { ...b, ask: { ...b.ask, turn: true } } : b));
}

/** Every bar's label (null: none asked, or left out), in the bars' order. */
export function placeLabels(all: readonly LabelBar[]): (PlacedLabel | null)[] {
  const bars = settleSeriesTurn(all);
  const out: (PlacedLabel | null)[] = bars.map((b) => {
    const p = b.ask ? first(b, b.ask) : null;
    if (!p) return null;
    return { ...p, top: b.baseUp + (p.side === 1 && b.dir > 0 ? p.at + p.along : Math.max(b.out, b.end)) };
  });
  const tops = out.map((p, i) => Math.max(p?.top ?? -Infinity, bars[i]!.dir > 0 ? bars[i]!.baseUp + bars[i]!.out : bars[i]!.baseUp + bars[i]!.end));
  const lifted = out.map((p, i) => {
    const b = bars[i]!;
    if (!p || p.side !== 1 || b.dir < 0) return p;
    const others: Neighbour[] = bars.flatMap((o, j) => (j === i ? [] : [{ lo: o.lo, hi: o.hi, top: tops[j]! }]));
    const mid = (b.lo + b.hi) / 2;
    const bottom = liftOver(mid - p.across / 2, mid + p.across / 2, b.baseUp + p.at, others);
    if (bottom <= b.baseUp + p.at) return p;
    const at = bottom - b.baseUp;
    return b.edge - at >= p.along ? { ...p, at, top: b.baseUp + at + p.along } : null; // no room over the neighbour: left out
  });
  return lifted;
}
