// The notes a fit result carries when its peak is not where the data are (calc/fit_peak_range.py and
// calc/fit_peak_range_paths.py: the machine-readable `peakRangeNotes`, never a failure and never a change to
// exitFlag / warnings). Pure. A global fit's notes carry the 0-based `dataset` they judged; the Peak analyzer's
// model fit names them `peak_range_notes` (its response is snake_case).

export interface PeakRangeNote {
  code: "peak-centre-outside-range" | "peak-wider-than-range";
  peak: string | null;
  param: string;
  value: number;
  lo: number;
  hi: number;
  text: string;
  dataset?: number;
}

const CODES = ["peak-centre-outside-range", "peak-wider-than-range"];

/** The peak-range notes of a fit result of any path (malformed entries are left out). */
export function peakRangeNotes(result: object | null | undefined): PeakRangeNote[] {
  const r = (result ?? {}) as Record<string, unknown>;
  const raw = r.peakRangeNotes ?? r.peak_range_notes;
  if (!Array.isArray(raw)) return [];
  return raw.filter((n): n is PeakRangeNote => {
    const o = (n ?? {}) as Record<string, unknown>;
    return typeof o.text === "string" && typeof o.code === "string" && CODES.includes(o.code);
  });
}

/** The note sentences of a result, each once (a note repeated by two fits of one comparison reads once). */
export function peakRangeTexts(...results: (object | null | undefined)[]): string[] {
  return [...new Set(results.flatMap((r) => peakRangeNotes(r).map((n) => n.text)))];
}
