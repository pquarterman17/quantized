// Acceptance pass 15 U6: a snapshot result (Fit Y by X, Statistical tests, ...) is judged out of date by its source
// FINGERPRINT, which `entity.stale` does not carry until something stamps it, so its Library row never said so while
// the result window did. This asks the window's own authority (`snapshotResultState`), through a lazy import so the
// eager Library bundle does not grow by the freshness module.

import { useEffect, useState } from "react";

import type { AnalysisResult } from "../../lib/analysisResult";
import { planReopen, type ReopenPlan } from "../../lib/committedOutputReopen";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";

// An X-window output holds the rows it read (`parameters.xRangeRows`, lib/recordedXWindowRows.ts): the Library judges it by the
// SAME rule as the result panel (lib/committedOutputCurrent.ts and lib/reopenAvailability.ts), loaded lazily the first time such
// a row mounts so the eager bundle does not carry the rule. Outputs without the record keep the flag-only behaviour.
const WINDOW_ROWS_KEY = "xRangeRows";
type Availability = typeof import("../../lib/reopenAvailability");
let availability: Availability | null = null;
const loadAvailability = (): Promise<Availability> => import("../../lib/reopenAvailability").then((m) => (availability = m));
const holdsWindowRows = (result: AnalysisResult | null): boolean => result?.parameters?.[WINDOW_ROWS_KEY] !== undefined;

/** The reopen plan the Library menu offers: the panel's own (`planReopenAvailable`) once the rule has loaded, which a mounted row
 *  of an X-window output triggers before its menu can open; the click's own refusal is the backstop either way. */
export function libraryReopenPlan(result: AnalysisResult, datasets: readonly Dataset[]): ReopenPlan {
  return availability && holdsWindowRows(result) ? availability.planReopenAvailable(result, datasets) : planReopen(result, datasets);
}

/** True when `result` is out of date: flagged stale, or (a snapshot result) its sources no longer match. */
export function useResultOutOfDate(result: AnalysisResult | null): boolean {
  const datasets = useApp((s) => (result ? s.datasets : null)); // stable references; null keeps other rows idle
  const results = useApp((s) => (result ? s.analysisResults : null));
  const [late, setLate] = useState(false);
  const [settled, setSettled] = useState(false); // an X-window output that is current by its own rows, whatever its flag says
  useEffect(() => {
    if (!result || !datasets) return;
    let live = true;
    void import("../../lib/analysisResultFreshness")
      .then((m) => live && setLate(m.isSnapshotResult(result) && m.snapshotResultState(result, datasets, results ?? undefined) === "out-of-date"))
      .catch(() => undefined); // the chunk would not load: the flag alone decides
    if (holdsWindowRows(result)) {
      void Promise.all([loadAvailability(), import("../../lib/committedOutputCurrent")])
        .then(([, m]) => live && setSettled(m.committedOutputCurrent(result, datasets)))
        .catch(() => undefined);
    } else setSettled(false);
    return () => { live = false; };
  }, [result, datasets, results]);
  return (!!result?.stale && !settled) || late;
}
