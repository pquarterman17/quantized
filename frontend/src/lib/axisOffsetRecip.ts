// Origin's "Offset reciprocal" scale (item 54, P5): a value v sits at -1 / (v + c), where the offset c is typed (the key
// `AxisFormat.recipOffset`; Origin's own offset is not read from a file). Higher values stay higher; the axis stretches the
// values just above -c and squeezes the large ones. The domain is v + c > 0: a value outside it is not drawn (the line breaks
// there, `lib/logGaps.ts`) and a typed limit outside it is refused. Screen half of `calc/axis_offset_recip.py`; both are pinned by
// `tests/fixtures/wire/axis_offset_recip.json`. Loaded with the axis extras.

import { niceStep, PROB_MIN_GAP_PX } from "./axisScales";

const EPS = 1e-9;
const p12 = (v: number): number => Number(v.toPrecision(12));

/** Is `v` inside the scale's domain (`v + c > 0`)? */
export const inRecipDomain = (v: number, c: number): boolean => Number.isFinite(v) && v + c > 0;
/** The position of `v` (NaN off the domain: not drawn). */
export const recipForward = (v: number, c: number): number => (inRecipDomain(v, c) ? -1 / (v + c) : NaN);
/** The value at position `z` (`z` < 0). */
export const recipBackward = (z: number, c: number): number => (z < 0 ? -1 / z - c : NaN);

/** The auto range over in-domain data `[lo, hi]` (null = none): out to the nearest nice values, never past the domain. */
export function recipAutoRange(lo: number | null, hi: number | null, c: number): [number, number] {
  if (lo === null || hi === null) return [p12(1 - c), p12(10 - c)];
  const step = niceStep((hi - lo) / 5);
  let a = p12(Math.floor(lo / step + EPS) * step);
  const b = p12(Math.ceil(hi / step - EPS) * step);
  if (!inRecipDomain(a, c)) a = lo;
  return b > a ? [a, b] : [a, p12(a + step)];
}

/** The majors inside `[min, max]`: 1-2-5 steps of the value, thinned from the stretched (low) end so no two sit closer than
 *  `PROB_MIN_GAP_PX` on an axis `room` px long (no thinning without `room`). */
export function recipTicks(min: number, max: number, c: number, room?: number): number[] {
  const [lo, hi] = min <= max ? [min, max] : [max, min];
  if (!(hi > lo)) return [];
  const step = niceStep((hi - lo) / 6);
  const all: number[] = [];
  for (let n = Math.ceil(lo / step - EPS); n <= Math.floor(hi / step + EPS) && all.length < 200; n++) {
    const v = p12(n * step);
    if (inRecipDomain(v, c)) all.push(v);
  }
  if (room === undefined || !(room > 0) || all.length < 3) return all;
  const span = Math.abs(recipForward(hi, c) - recipForward(lo, c));
  if (!(span > 0)) return all;
  const kept: number[] = [];
  for (const v of all) {
    const z = recipForward(v, c);
    if (kept.every((k) => Math.abs(z - recipForward(k, c)) * (room / span) >= PROB_MIN_GAP_PX - 1e-9)) kept.push(v);
  }
  return kept;
}
