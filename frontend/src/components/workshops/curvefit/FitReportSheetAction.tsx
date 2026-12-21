// Curve Fit > Fit report: "Report sheet" (plan item 61, W42). Writes the report the section
// shows as an ordinary worksheet of the project (lib/fitReportSheet.ts) through the shared
// committed-output contract, so it is marked Out of date when the fitted data change. When this
// fit already has a report sheet the button UPDATES it in place (same sheet, so plots and
// formulas that read it follow); an edited sheet is never replaced, a new one is added.

import type { FitReportResult } from "../../../lib/api/fitReport";
import { findReportResult } from "../../../lib/fitReportSheet";
import type { CalcResult, Dataset } from "../../../lib/types";
import { replaceBlockedReason } from "../../../lib/committedOutputReopen";
import { useApp } from "../../../store/useApp";
import type { FittedData } from "../../../store/curveFitSession";
import { Button } from "../../primitives";
import { commitFitReportSheet } from "./fitReportSheetWrite";

interface Props {
  dataset: Dataset;
  model: string;
  paramNames: readonly string[];
  result: CalcResult;
  fitData: FittedData;
  rep: FitReportResult | null;
  weighted: boolean;
}

export default function FitReportSheetAction({ dataset, model, paramNames, result, fitData, rep, weighted }: Props) {
  const existing = useApp((s) => findReportResult(s.analysisResults, dataset.id, fitData.yKey));
  // An edited report sheet is never overwritten: a new one is added beside it, and the status says so.
  const blocked = useApp((s) => (existing ? replaceBlockedReason(existing, s.datasets.find((x) => x.id === existing.outputs[0]?.datasetId)) : null));
  const write = () => {
    if (!rep) return;
    commitFitReportSheet({ dataset, model, paramNames, params: (result.params as number[] | undefined) ?? [], yKey: fitData.yKey, xKey: fitData.xKey, rep, weighted, existing, blocked, ...(fitData.resolutionNote ? { resolution: fitData.resolutionNote } : {}) });
  };
  return (
    <Button size="sm" disabled={!rep} onClick={write}
      title={existing ? "Rewrite this fit's report worksheet with the numbers shown here" : "Write the report tables as a read-only worksheet that is marked out of date when the fit or its data change"}>
      {existing ? "Update report sheet" : "Report sheet"}
    </Button>
  );
}
