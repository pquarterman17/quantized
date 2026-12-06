// Which tick numbers of an axis are written when they stand close together: the screen half of the export's rule
// (`calc/figure_tick_crowd.py`, numbers): when two neighbouring numbers come within a third of an em of each other, every
// k-th from the first is kept, k the smallest that leaves that gap between the kept ones; then a hidden number that clears
// every visible one comes back (the last first). The tick marks stay; only the numbers are thinned. Pure.

/** A third of an em: the clear space kept between two numbers (the export's 0.35 em). */
export const LABEL_GAP_EM = 0.35;
/** The height of one line of numbers in ems, as matplotlib's text box measures it (digits plus the line's descent). */
export const LABEL_LINE_EM = 1;

/** For the positions `at` (px along the axis, any order) of numbers `em` px tall: which ones are written. */
export function keptLabels(at: number[], em: number): boolean[] {
  const n = at.length;
  const keepAll = new Array<boolean>(n).fill(true);
  if (n < 2 || !(em > 0)) return keepAll;
  const need = em * (LABEL_LINE_EM + LABEL_GAP_EM);
  const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b]);
  const clear = (a: number, b: number): boolean => Math.abs(at[a] - at[b]) >= need;
  const along = (idx: number[]): boolean => idx.every((v, j) => j === 0 || clear(idx[j - 1], v));
  if (along(order)) return keepAll;
  let step = n;
  for (let k = 2; k < n; k++) {
    if (along(order.filter((_, j) => j % k === 0))) { step = k; break; }
  }
  const shown = new Set(order.filter((_, j) => j % step === 0));
  const rest = order.map((_, j) => j).filter((j) => j % step !== 0).sort((a, b) => Number(a !== n - 1) - Number(b !== n - 1) || a - b);
  for (const j of rest) if ([...shown].every((s) => clear(order[j], s))) shown.add(order[j]);
  return at.map((_, i) => shown.has(i));
}
