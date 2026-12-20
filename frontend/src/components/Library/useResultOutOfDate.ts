// A Library row says "Out of date" exactly when the result window's badge does (acceptance pass 15 U6, sweep S14 faults 5
// and 6): one function, `analysisResultStatus`, behind both, loaded lazily so the eager Library bundle does not grow.

import { useEffect, useState } from "react";

import type { AnalysisResult } from "../../lib/analysisResult";
import { planReopen, reopenLabel, type ReopenPlan } from "../../lib/committedOutputReopen";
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

/** The reopen plan the Library menu offers: the panel's own (`planReopenAvailable`) once the rule has loaded. Until it has, an
 *  X-window output is NEVER judged by the old plan: the item is disabled as "checking..." and the load starts. The menus wait
 *  for the rule before they open (`afterLibraryRule`), so the first open reads the same rule as every later one. */
export function libraryReopenPlan(result: AnalysisResult, datasets: readonly Dataset[]): ReopenPlan {
  if (!holdsWindowRows(result)) return planReopen(result, datasets);
  if (availability) return availability.planReopenAvailable(result, datasets);
  void loadAvailability().catch(() => undefined);
  return { ok: false, label: reopenLabel(result), reason: "Checking whether the rows this result read changed…" };
}

/** Runs `then` now, or once the lazy rule of an X-window output has loaded (a failed load runs it too: the item then stays
 *  disabled as "checking", never the old plan). */
export function afterLibraryRule(entity: unknown, then: () => void): void {
  const result = entity as AnalysisResult | null;
  if (availability || !holdsWindowRows(result)) then();
  else void loadAvailability().then(then, then);
}

/** True when `result` is out of date: the SAME judgement as the result window's badge (`analysisResultStatus`, for every kind of
 *  result: output worksheets' stale marks, the reflectivity record, the peak table, the saved fit, snapshot fingerprints), read
 *  through a lazy import so the eager Library bundle does not carry it. Until that module has loaded the persisted flag decides. */
export function useResultOutOfDate(result: AnalysisResult | null): boolean {
  const datasets = useApp((s) => (result ? s.datasets : null)); // stable references; null keeps other rows idle
  const results = useApp((s) => (result ? s.analysisResults : null));
  const staleDatasets = useApp((s) => (result ? s.staleDatasets : null));
  const staleFits = useApp((s) => (result ? s.staleFits : null));
  const namedRanges = useApp((s) => (result ? s.namedRanges : null));
  const [status, setStatus] = useState<string | null>(null); // the window's own word, once known
  const [settled, setSettled] = useState(false); // an X-window output that is current by its own rows, whatever its flag says
  useEffect(() => {
    if (!result || !datasets || !results || !staleDatasets || !staleFits || !namedRanges) return;
    let live = true;
    void import("../workshops/analysisresults/analysisResultStatus")
      .then((m) => live && setStatus(m.analysisResultStatus(result, { datasets, analysisResults: results, staleDatasets, staleFits, namedRanges })))
      .catch(() => undefined); // the chunk would not load: the flag alone decides
    if (holdsWindowRows(result)) {
      void Promise.all([loadAvailability(), import("../../lib/committedOutputCurrent")])
        .then(([, m]) => live && setSettled(m.committedOutputCurrent(result, datasets)))
        .catch(() => undefined);
    } else setSettled(false);
    return () => { live = false; };
  }, [result, datasets, results, staleDatasets, staleFits, namedRanges]);
  return status !== null ? status === "Out of date" : !!result?.stale && !settled;
}
