// Baseline's words for the shared range replay (lib/analysisRangeReplay).

import { analysisRangeReplay, type RangeReplay, type RangeWords, type RecordedRange } from "./analysisRangeReplay";
import type { Dataset } from "./types";

export { recordedRange, type RecordedRange } from "./analysisRangeReplay";

/** The fewest points the baseline methods read. */
export const MIN_BASELINE_POINTS = 3;
export const BASELINE_RANGE_NOUN = "baseline range";
export const BASELINE_WORDS: RangeWords = { noun: BASELINE_RANGE_NOUN, min: MIN_BASELINE_POINTS };

export const baselineRangeReplay = (ds: Dataset, recorded: RecordedRange, xKey: number | null): RangeReplay =>
  analysisRangeReplay(ds, recorded, xKey, BASELINE_WORDS);
