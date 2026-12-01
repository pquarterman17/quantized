// The "Input X range" line of a saved OUTPUT worksheet's overview, beside "Input rows": the X window the tool read when
// the result was saved (`parameters.xRange`, lib/savedXRange.ts), and a "Go to source rows" that selects the rows inside it.
// The button is the replay: it is judged by the same predicate a snapshot's reopen uses (lib/recordedXRangeReplay.ts) and is
// disabled, with the reason, when the source changed or its X column moved. Nothing is rendered without a recorded window.

import { useMemo } from "react";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { recordedRowsCurrent } from "../../../lib/recordedRangeNav";
import { planRecordedXRows } from "../../../lib/recordedXRangeReplay";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import { readRecordedXRange, recordedXRangeLabel, X_RANGE_PARAM } from "../../../lib/savedXRange";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives";

export default function RecordedXRangeLine({ result, onDone }: { result: AnalysisResult; onDone?: () => void }) {
  const datasets = useApp((s) => s.datasets);
  const window = readRecordedXRange(result.parameters?.[X_RANGE_PARAM]);
  const plan = useMemo(() => planRecordedXRows(result, datasets, recordedRowsCurrent(result, datasets)), [result, datasets]);
  if (!window) return null;
  return <div><dt>Input X range</dt><dd>{recordedXRangeLabel(window)} (when saved)
    {plan && <> <Button size="sm" disabled={!plan.ok}
      title={plan.ok ? `Open “${plan.sourceName}” with the ${plan.rows.length.toLocaleString()} rows inside ${plan.label} selected, the rows this result read when it was saved` : plan.reason}
      onClick={() => {
        if (!plan.ok) return;
        void runLazy("Opening the source…", () => import("../../../store/recordedXRangeNav")).then((m) => { m.goToRecordedXRows(plan); onDone?.(); }, onLoadFailure);
      }}>Go to source rows</Button></>}
  </dd></div>;
}
