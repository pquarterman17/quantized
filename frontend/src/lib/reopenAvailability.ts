// Can a committed output reopen in its tool RIGHT NOW? `planReopen` judges the recorded recipe; a result that read an X window
// is also judged by the one predicate "Go to source rows" and the reopen itself use (`planRecordedXRange`), so the button is
// disabled with the reason instead of promising a restore and then refusing on click (pass 29 C1). Pure: no store, no React.

import { planReopen, type ReopenPlan } from "./committedOutputReopen";
import { recordedRowsCurrent } from "./recordedRangeNav";
import { planRecordedXRange } from "./recordedXRangeReplay";
import type { AnalysisResult } from "./analysisResult";
import type { Dataset } from "./types";

export function planReopenAvailable(result: AnalysisResult, datasets: readonly Dataset[]): ReopenPlan {
  const plan = planReopen(result, datasets);
  if (!plan.ok) return plan;
  const x = planRecordedXRange(result, datasets, recordedRowsCurrent(result, datasets));
  return x && !x.ok ? { ok: false, label: plan.label, reason: x.reason } : plan;
}
