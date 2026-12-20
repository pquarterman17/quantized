// Baseline subtraction shifts the curve and leaves the source's error columns as they are: say so, and say that the
// baseline's own uncertainty is not part of them (only when the source binds an error for the subtracted curve).

import { errorsKeptNote } from "../../../lib/derivedErrorCarry";
import type { Dataset } from "../../../lib/types";

const WHAT = "the baseline's own uncertainty";

/** "; error column "x" kept unchanged (...)", or "". */
export function keptNote(ds: Dataset | null | undefined, yKey: number): string {
  const note = ds ? errorsKeptNote(ds, yKey, WHAT) : "";
  return note ? `; ${note}` : "";
}

/** The batch's note: how many of its sources bind an error (the same wording as one). */
export function batchNote(sources: readonly Dataset[], outputs: readonly { data: { metadata: Record<string, unknown> } }[]): string {
  const yKeyOf = (i: number): number => {
    const b = outputs[i]?.data.metadata["baseline_source"] as { y_key?: number } | undefined;
    return b?.y_key ?? 0;
  };
  const noted = sources.filter((ds, i) => errorsKeptNote(ds, yKeyOf(i), WHAT) !== "").length;
  return noted === 0 ? "" : `; the error column of ${noted} kept unchanged (${WHAT} not included)`;
}
