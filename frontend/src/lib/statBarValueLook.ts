// The look of the data labels an Origin Pareto page drew on its bars, as the Stat Stage keeps it in `Dist2Extra.paretoBarValue` (F-1470):
// the same `{ position, ratio, dx, dy, percent? }` a column's `SeriesStyle.barValueOrigin` holds (`lib/barValueOrigin.ts`, lazy). Kept apart and
// dependency-free so the eager store can validate a saved or imported value without loading the painter.
import { RATIO_MAX, RATIO_MIN } from "./originTextSize";

export interface BarValueLook {
  position: "outside" | "centre";
  ratio: number;
  dx: number;
  dy: number;
  percent?: true;
}

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** The validated look, or undefined (a bad field reads the whole label as absent). */
export function cleanBarValue(raw: unknown): BarValueLook | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const o = raw as Record<string, unknown>;
  if (o.position !== "outside" && o.position !== "centre") return undefined;
  const dx = o.dx ?? 0, dy = o.dy ?? 0;
  if (!within(o.ratio, RATIO_MIN, RATIO_MAX) || !within(dx, 0, 1000) || !within(dy, 0, 1000)) return undefined;
  return { position: o.position, ratio: o.ratio, dx, dy, ...(o.percent === true ? { percent: true as const } : {}) };
}
