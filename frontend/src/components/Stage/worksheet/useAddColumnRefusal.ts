// Why the formula bar's "Add column" cannot succeed for the formula typed, before it is clicked: a constant-argument
// error (an even window, a negative order, a cutoff past Nyquist ...). It is the ONE predicate the add itself refuses on
// (`constantArgumentRefusal`, `store/derivedColumnRun.ts`) and Set Column Values disables its button on, so the bar's
// button, its Enter key and the add agree. A value-level error (a blank cell) is not refused: the add keeps its badge.

import { useDeferredValue, useMemo } from "react";

import { constantArgumentRefusal } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";

/** The refusal for `formula` on `ds`, or null: nothing typed, still evaluating what was just typed, or it can be added. */
export function useAddColumnRefusal(ds: Dataset, datasets: readonly Dataset[], formula: string): string | null {
  const deferred = useDeferredValue(formula);
  const refusal = useMemo(() => (deferred.trim() ? constantArgumentRefusal(ds, datasets, deferred) : null), [ds, datasets, deferred]);
  return deferred === formula ? refusal : null;
}
