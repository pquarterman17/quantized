// Whether two decoded Origin axis ranges are the SAME scale: the test behind every "is this layer a
// second Y axis (or a second X axis) of that one" decision. The io side reads it the same way
// (io/origin_project/opju_second_axis.py).
//
// - A linear and a log axis are never the same, whatever their limits.
// - The limits are compared end by end, so 0..1 and 1..0 are different ranges.
// - "Equal" is relative to the spans themselves (1e-6 of the smaller one), never to 1: axes in emu
//   or A run at 1e-7 and below. Log axes are compared in decades.
// - A zero span equals only the exact same pair of numbers; a non-finite limit equals nothing.

export function sameAxisRange(
  aFrom: number, aTo: number, aLog: boolean, bFrom: number, bTo: number, bLog: boolean,
): boolean {
  if (!aLog !== !bLog) return false;
  const log = aLog && Math.min(aFrom, aTo, bFrom, bTo) > 0;
  const [a0, a1, b0, b1] = [aFrom, aTo, bFrom, bTo].map((v) => (log ? Math.log10(v) : v));
  if (![a0, a1, b0, b1].every(Number.isFinite)) return false;
  const tol = 1e-6 * Math.min(Math.abs(a1 - a0), Math.abs(b1 - b0));
  return Math.abs(a0 - b0) <= tol && Math.abs(a1 - b1) <= tol;
}
