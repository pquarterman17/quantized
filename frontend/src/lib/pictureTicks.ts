// The ticks of a true-colour picture's axes: round values (1, 2, 5 times a power of ten, about six across the span) and their labels. Pure.
// The vector export sets the same ticks explicitly (`calc/figure_picture.py` `nice_ticks` / `tick_text`); both are pinned by
// `tests/fixtures/wire/picture_view.json`, so the numbers on the axes are the same on screen and in the figure.

const STEPS = [1, 2, 5, 10];

/** Round tick values inside [min(lo, hi), max(lo, hi)], ascending; none for a span that is not a positive finite number. */
export function niceTicks(lo: number, hi: number, target = 6): number[] {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  const span = b - a;
  if (!(Number.isFinite(a) && Number.isFinite(b) && span > 0)) return [];
  const raw = span / Math.max(target, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.find((s) => s * mag >= raw * (1 - 1e-12)) ?? 10) * mag;
  const first = Math.ceil(a / step - 1e-9);
  const last = Math.floor(b / step + 1e-9);
  const out: number[] = [];
  for (let k = first; k <= last; k++) out.push(Number((k * step).toPrecision(12)) + 0);
  return out;
}

/** The labels of `values` (`niceTicks` output): fixed decimals from the spacing, never "-0". */
export function tickText(values: readonly number[]): string[] {
  if (values.length < 2) return values.map((v) => String(v));
  const step = Math.abs(values[1]! - values[0]!);
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return values.map((v) => {
    const t = v.toFixed(decimals);
    return t.startsWith("-") && Number(t) === 0 ? t.slice(1) : t;
  });
}
