// Readable labels on a date axis: one rule for the screen (lib/axisExtras.ts) and the export (calc/date_label_fit.py), pinned by
// tests/fixtures/wire/date_labels.json (written by lib/dateLabelFit.test.ts, read by tests/test_date_label_fit.py).
//
// The ticks never move: a typed or Origin step keeps EVERY tick mark. Only the text is chosen, in this order, stopping at the first
// that fits (a label fits when it clears its neighbour by one character):
//   1. the labels as they are (an axis whose labels already fit stays as it is);
//   2. when the labels are automatic and every tick lies at a whole day, month or year: a shorter form, the year only on the first
//      label and where it changes ("2022-06-07", "06-17", ..., "2023-01-06");
//   3. every 2nd, 5th, 10th, 20th ... label of the same text, the rest blank; of each `step` ticks the one that labels the most
//      calendar boundaries stays (a midnight before a noon, a January before a March), the first on a tie.
// A label the user typed, or a date format the user chose (`auto` false), keeps its form and is only thinned.

import { type DateMode, dateTickTexts, iso } from "./dateTickText";

export type { DateMode };

export interface FitInput {
  /** The ticks (epoch seconds, UTC), any order; a non-finite one carries no label. */
  ticks: readonly number[];
  /** The labels as the axis writes them, one per tick (null: none). */
  full: readonly (string | null)[];
  /** True for the automatic labels (the shorter form is allowed). */
  auto: boolean;
  /** The size of a label ALONG the axis, px: its width on X, its height on Y. */
  size: (label: string) => number;
  /** The tick's place along the axis, px. */
  pos: (tick: number) => number;
  /** One character, px. */
  gap: number;
  /** The tick format (default `datetime`): thinned labels are written again for the ticks that remain. */
  mode?: DateMode;
  /** Where the text may be, along the axis in the unit of `pos` (the canvas or the figure): a label that would cross it is left out. */
  span?: readonly [number, number];
}

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const DAY = 86_400;

/** The shorter form of `ticks` (in axis order) when every one lies at a whole day, else null: the year only on the first label and where it changes. */
export function shortDateLabels(ticks: readonly number[]): string[] | null {
  const s = ticks.map(iso);
  if (!s.length || s.some((x, i) => !x || ticks[i] % DAY)) return null;
  const years = s.every((x) => x!.slice(5, 10) === "01-01");
  const months = s.every((x) => x![8] === "0" && x![9] === "1");
  let before = "";
  return s.map((x) => {
    const show = x!.slice(0, 4) !== before;
    before = x!.slice(0, 4);
    return years ? x!.slice(0, 4) : months ? (show ? x!.slice(0, 7) : x!.slice(5, 7)) : show ? x!.slice(0, 10) : x!.slice(5, 10);
  });
}

/** How much a tick is a boundary of the calendar: January 1st 16, the first of a month 4, a midnight 1, anything else 0. */
const rank = (t: number): number => (t % DAY ? 0 : iso(t)!.slice(5, 10) === "01-01" ? 16 : iso(t)![8] + iso(t)![9] === "01" ? 4 : 1);

/** Which of every `step` ticks keeps its label: the one that labels the most calendar boundaries (midnights, firsts of months, Januaries); the first on a tie. */
function phase(ticks: readonly number[], step: number): number {
  const score = (o: number) => ticks.reduce((s, t, k) => s + (k % step === o && Number.isFinite(t) ? rank(t) : 0), 0);
  let best = 0;
  for (let o = 1; o < step; o++) if (score(o) > score(best)) best = o;
  return best;
}

/** The labels of `inp.ticks`, in the order given: the first form of the module's list that fits, and none that crosses the edge. */
export function fitDateLabels(inp: FitInput): (string | null)[] {
  const got = thin(inp);
  const [lo, hi] = inp.span ?? [-Infinity, Infinity];
  return got.map((l, i) => (l != null && (inp.pos(inp.ticks[i]) - inp.size(l) / 2 < lo || inp.pos(inp.ticks[i]) + inp.size(l) / 2 > hi) ? null : l));
}

function thin(inp: FitInput): (string | null)[] {
  const order = inp.ticks.map((t, i) => [t, i] as const).filter(([t, i]) => Number.isFinite(t) && inp.full[i] != null && inp.full[i] !== "").sort((a, b) => a[0] - b[0]);
  const out = (shown: readonly number[], text: (k: number) => string | null) => {
    const r: (string | null)[] = inp.ticks.map(() => null);
    for (const k of shown) r[order[k][1]] = text(k);
    return r;
  };
  const fits = (labels: readonly (string | null)[], shown: readonly number[]): boolean => {
    for (let a = 1; a < shown.length; a++) {
      const [i, j] = [order[shown[a - 1]], order[shown[a]]];
      const [li, lj] = [labels[i[1]] ?? "", labels[j[1]] ?? ""];
      if (Math.abs(inp.pos(j[0]) - inp.pos(i[0])) < (inp.size(li) + inp.size(lj)) / 2 + inp.gap) return false;
    }
    return true;
  };
  const all = order.map((_, k) => k);
  const asIs = out(all, (k) => inp.full[order[k][1]]);
  if (fits(asIs, all)) return inp.full.map((l) => l);
  const short = inp.auto ? shortDateLabels(order.map((o) => o[0])) : null;
  if (short && fits(out(all, (k) => short[k]), all)) return out(all, (k) => short[k]);
  for (const step of STEPS.slice(1)) {
    const shown = all.filter((k) => k % step === phase(order.map((o) => o[0]), step));
    const left = shown.map((k) => order[k][0]);
    const sub = inp.auto ? shortDateLabels(left) ?? (dateTickTexts(left, inp.mode ?? "datetime") as string[]) : null;
    const text = (k: number) => (sub ? sub[shown.indexOf(k)] : inp.full[order[k][1]]);
    if (fits(out(shown, text), shown) || shown.length === 1) return out(shown, text);
  }
  return out([0], (k) => inp.full[order[k][1]]);
}
