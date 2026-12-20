// The notes a fit result carries when its peak is not where the data are (calc/fit_peak_range.py: the
// machine-readable `peakRangeNotes`, never a failure and never a change to exitFlag / warnings). Pure.

import type { CalcResult } from "./types";

export interface PeakRangeNote {
  code: "peak-centre-outside-range" | "peak-wider-than-range";
  peak: string | null;
  param: string;
  value: number;
  lo: number;
  hi: number;
  text: string;
}

/** The peak-range notes of a fit result (malformed entries are left out). */
export function peakRangeNotes(result: CalcResult | null | undefined): PeakRangeNote[] {
  const raw = result?.peakRangeNotes;
  if (!Array.isArray(raw)) return [];
  return raw.filter((n): n is PeakRangeNote => {
    const o = (n ?? {}) as Record<string, unknown>;
    return typeof o.text === "string" && (o.code === "peak-centre-outside-range" || o.code === "peak-wider-than-range");
  });
}
