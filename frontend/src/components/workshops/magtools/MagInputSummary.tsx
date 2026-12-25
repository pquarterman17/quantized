// The magnetometry tools' line of the shared input contract
// (lib/analysisInputs): the plotted moment against its own X. The tools resolve their rows through the
// same resolver and column choice (`./magInputs`), so this line is what they read.
//
// Three row uses, each said in its own words:
//  * "background": the FIT reads the analysis view (excluded and filtered-out rows left out) unless "Use
//    excluded/filtered rows" is on; the subtraction reaches every row, so the output is row-aligned;
//  * "convert" (Units, Internal field, Derived): every row is converted and the output keeps the source's
//    excluded and filtered-out rows excluded;
//  * "analysis" (Curie-Weiss): fits the analysis view.

import { ROW_POLICY } from "../../../lib/analysisInputs";
import { useActiveDataset, useApp } from "../../../store/useApp";
import AnalysisInputSummary from "../analysisselection/AnalysisInputSummary";
import { useAnalysisInputs } from "../analysisselection/useAnalysisInputs";
import { magColumns } from "./magInputs";
import type { MagFitRows } from "./magRows";

export type MagRowUse = "background" | "convert" | "analysis";

const FITTED_NOTE = " The background is fitted on these rows and subtracted from every row, so the output keeps all of them.";

export default function MagInputSummary({ use, fitRows = "analysis-view" }: { use: MagRowUse; fitRows?: MagFitRows }) {
  const active = useActiveDataset();
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  // The tools' own column choice (`magColumns`): the first channel when nothing is plotted.
  const cols = active ? magColumns(active, xKey, yKeys, seriesOrder) : null;
  const allRows = use === "convert" || (use === "background" && fitRows === "all");
  const inputs = useAnalysisInputs({
    xKey: cols ? cols.xKey : null,
    yKeys: [cols ? cols.yKey : 0],
    // Curie-Weiss writes a row-aligned output worksheet that a saved result could not
    // describe under a row range, so it keeps every row of the analysis view and says so.
    policy: allRows ? ROW_POLICY.fullWorksheet : ROW_POLICY.analysisViewAllRows,
  });
  if (!active) return null;
  const note = (base: string): string => {
    if (use === "analysis") return base;
    if (use === "background") return fitRows === "all" ? `${base} Every row is fitted and subtracted.` : `${base}${FITTED_NOTE}`;
    const counts = inputs.ok && inputs.countsKnown ? inputs : null;
    const tally = counts && counts.excludedCount + counts.filteredCount > 0
      ? ` (${counts.excludedCount.toLocaleString()} excluded, ${counts.filteredCount.toLocaleString()} filtered-out)` : "";
    return `Every worksheet row is converted${tally}; excluded and filtered-out rows stay excluded in the output. Selected rows are not used. The graph X range is not applied.`;
  };
  return <AnalysisInputSummary inputs={inputs} note={note} />;
}
