// The X window a SAVED result was read under (Time series, the one snapshot tool with an X role). Beside
// `parameters.rowRange` (lib/inputRowRange.ts), a result that read an X range records `parameters.xRange`:
// `{ lo, hi }` in the worksheet X column's own units, inclusive, plus the X column's name when saved.
//
// HISTORICAL, NEVER LIVE: it says what the result was computed on. A reopen puts it back only while the source is the
// one the result was saved from (the result's freshness) and its X column is still the one named; otherwise the reopen
// is refused with the reason and nothing is read on other points (lib/recordedXRangeReplay.ts).
//
// Fit model's window is on ONE of its continuous predictors (`col`: its column key, -1 = the worksheet X; `xName` its
// name then). Time series has no `col`: its window is always on the worksheet X.
//
// An older release reads `parameters` as an open map, keeps the key, and ignores it: its reopen would then read EVERY
// point. So a file holding one is written as v10 (lib/workspaceValueGates.ts RESULT_X_RANGE). Pure: no store, no React.

import type { XFitRange } from "./analysisRangeRule";

/** Envelope `parameters` key of a snapshot result's recorded X window. */
export const X_RANGE_PARAM = "xRange";

export interface RecordedXRange {
  lo: number;
  hi: number;
  /** The X column's name when the result was saved (provenance, and what a reopen checks). */
  xName?: string;
  /** The column the window was read on (Fit model's chosen predictor), absent for the worksheet X (Time series). */
  col?: number;
}

export function recordXRange(range: XFitRange, xName?: unknown, col?: number | null): RecordedXRange {
  return {
    lo: range.lo, hi: range.hi, ...(typeof xName === "string" && xName ? { xName: xName.slice(0, 64) } : {}),
    ...(typeof col === "number" && Number.isInteger(col) ? { col } : {}),
  };
}

/** `value` as a recorded X window, or null for anything else (a hand-edited file): finite, `lo <= hi`. */
export function readRecordedXRange(value: unknown): RecordedXRange | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { lo, hi, xName, col } = value as Record<string, unknown>;
  if (typeof lo !== "number" || typeof hi !== "number" || !Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) return null;
  // A column key that is present but not an integer is a hand-edited file: unreadable, never read as the worksheet X.
  if (col !== undefined && !(typeof col === "number" && Number.isInteger(col) && col >= -1)) return null;
  return { lo, hi, ...(typeof xName === "string" && xName ? { xName: xName.slice(0, 64) } : {}), ...(col !== undefined ? { col: col as number } : {}) };
}

/** A key question that names the window; `question` itself when none was recorded (so every unranged key is unchanged). */
export function withXRange<Q extends Record<string, unknown>>(question: Q, range: RecordedXRange | null | undefined): Q {
  return range ? { ...question, xRange: [range.lo, range.hi], ...(range.col !== undefined ? { xCol: range.col } : {}) } : question;
}

/** "X 2 to 8" (the caller says "when saved"). */
export function recordedXRangeLabel(range: RecordedXRange): string {
  return `X ${range.lo} to ${range.hi}${range.xName ? ` (${range.xName})` : ""}`;
}
