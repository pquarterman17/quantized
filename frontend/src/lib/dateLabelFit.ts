// Readable labels on a date axis: one rule for the screen (lib/axisExtras.ts) and the export (calc/date_label_fit.py), pinned by
// tests/fixtures/wire/date_labels.json (written by lib/dateLabelFit.test.ts, read by tests/test_date_label_fit.py).
//
// The ticks never move: a typed or Origin step keeps EVERY tick mark. Only the text is chosen, in this order, stopping at the first
// that fits (a label fits when it clears its neighbour by one character):
//   1. the labels as they are (an axis whose labels already fit stays as it is);
//   2. when the labels are automatic and every tick lies at a whole day, month or year: a shorter form, the year only on the first
//      label and where it changes ("Jun 07, 2022", "Jun 17", ..., "Jan 06, 2023");
//   3. every 2nd, 5th, 10th, 20th ... label of the same text (the first label stays), the rest blank.
// A label the user typed, or a date format the user chose (`auto` false), keeps its form and is only thinned.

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
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const p2 = (n: number): string => String(n).padStart(2, "0");

/** The shorter form of `ticks` (in axis order) when every one lies at a whole day, else null. */
export function shortDateLabels(ticks: readonly number[]): string[] | null {
  const d = ticks.map((t) => new Date(t * 1000));
  if (!d.length || d.some((x) => Number.isNaN(x.getTime()) || x.getUTCHours() + x.getUTCMinutes() + x.getUTCSeconds() + x.getUTCMilliseconds() !== 0)) return null;
  const years = d.every((x) => x.getUTCMonth() === 0 && x.getUTCDate() === 1);
  const months = d.every((x) => x.getUTCDate() === 1);
  let before = NaN;
  return d.map((x) => {
    const year = x.getUTCFullYear();
    const show = year !== before;
    before = year;
    const mon = MONTHS[x.getUTCMonth()];
    if (years) return String(year);
    if (months) return show ? `${mon} ${year}` : mon;
    return show ? `${mon} ${p2(x.getUTCDate())}, ${year}` : `${mon} ${p2(x.getUTCDate())}`;
  });
}

/** The labels of `inp.ticks`, in the order given: the first form of the module's list that fits. */
export function fitDateLabels(inp: FitInput): (string | null)[] {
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
    const shown = all.filter((k) => k % step === 0);
    const sub = inp.auto ? shortDateLabels(shown.map((k) => order[k][0])) : null;
    const text = (k: number) => (sub ? sub[shown.indexOf(k)] : inp.full[order[k][1]]);
    if (fits(out(shown, text), shown) || shown.length === 1) return out(shown, text);
  }
  return out([0], (k) => inp.full[order[k][1]]);
}
