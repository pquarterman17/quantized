// "Stack curves" (Origin's Stack Lines, plan item 55 / C55): the Y offset of each curve, computed once and written into the curves' own
// `yOffset` (lib/curveOffsets.ts) -- so a stack is the same per-curve state as a hand-typed offset, drawn and exported by the same map.
// Modes: the SAME step between curves, the smallest step per pair that leaves no overlap, or a list of steps. A step is in data units or in
// percent of the axis (the span of the unstacked curves); on a log axis it is a number of DECADES (percent has no meaning there). Pure.

export type StackMode = "constant" | "auto" | "list";
export type StackUnit = "data" | "percent";

export interface StackCurve {
  /** The finite extent of the curve as drawn before the offset (its factor already applied). */
  min: number;
  max: number;
}

export interface StackSpec {
  mode: StackMode;
  unit: StackUnit;
  /** Constant mode: the step. */
  step: number;
  /** List mode: one step per curve after the first; the last entry repeats. */
  steps: readonly number[];
  log: boolean;
}

/** The lowest and highest value of column `ch` as drawn with `factor` (only positive ones on a log axis); 0, 0 when there is none. A loop: a
 *  long column spread into `Math.min` overflows the stack. */
export function curveRange(rows: readonly (readonly number[])[], ch: number, factor: number, log: boolean): StackCurve {
  let min = Infinity;
  let max = -Infinity;
  for (const row of rows) {
    const v = row[ch] * factor;
    if (!Number.isFinite(v) || (log && v <= 0)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return min <= max ? { min, max } : { min: 0, max: 0 };
}

/** The extent of each measurement: curves that share a slot (the cross sections of one measurement, lib/measurementSlots.ts) count together, so a
 *  stack has one step per MEASUREMENT. Slot k is entry k. */
export function mergeBySlot(curves: readonly StackCurve[], slots: readonly number[]): StackCurve[] {
  const out: StackCurve[] = [];
  curves.forEach((c, i) => {
    const k = slots[i] ?? i;
    const have = out[k];
    out[k] = have ? { min: Math.min(have.min, c.min), max: Math.max(have.max, c.max) } : c;
  });
  return out;
}

/** Parse "1, 2.5; 3" into finite numbers (null when any entry is not a number or none is given). */
export function parseSteps(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const nums = parts.map(Number);
  return nums.length > 0 && nums.every(Number.isFinite) ? nums : null;
}

/** The axis span the percent steps are a share of: the extent of all curves together. */
export function stackSpan(curves: readonly StackCurve[]): number {
  if (!curves.length) return 0;
  return Math.max(...curves.map((c) => c.max)) - Math.min(...curves.map((c) => c.min));
}

/** The gap `auto` leaves between neighbours: 5 % of the tallest curve (a curve of no height leaves none). */
const AUTO_GAP = 0.05;

/** The offset of every curve, in the order given: the first stays at 0, each next one is stacked on the one before it. */
export function stackOffsets(curves: readonly StackCurve[], spec: StackSpec): number[] {
  const out: number[] = [];
  const span = stackSpan(curves);
  const unit = (v: number): number => (spec.unit === "percent" && !spec.log ? (v / 100) * span : v);
  for (let i = 0; i < curves.length; i++) {
    if (i === 0) {
      out.push(0);
      continue;
    }
    let step: number;
    if (spec.mode === "constant") step = unit(spec.step);
    else if (spec.mode === "list") step = unit(spec.steps[Math.min(i - 1, spec.steps.length - 1)] ?? 0);
    else {
      const below = curves[i - 1];
      const here = curves[i];
      if (spec.log) {
        // Decades: lift this curve until its smallest value clears the previous curve's largest, then one more decade of air.
        step = below.max > 0 && here.min > 0 ? Math.max(0, Math.ceil(Math.log10(below.max / here.min))) : 0;
      } else {
        const tall = Math.max(...curves.map((c) => c.max - c.min));
        step = below.max - here.min + AUTO_GAP * tall; // offsets cumulate: this curve sits on the previous DRAWN top
      }
    }
    out.push((out[i - 1] ?? 0) + (Number.isFinite(step) ? step : 0));
  }
  return out;
}
