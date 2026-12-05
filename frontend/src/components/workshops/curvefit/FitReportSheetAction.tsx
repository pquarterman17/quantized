// Curve Fit > Fit report: "Report sheet" (plan item 61, W42). Writes the report the section
// shows as an ordinary worksheet of the project (lib/fitReportSheet.ts) through the shared
// committed-output contract, so it is marked Out of date when the fitted data change. When this
// fit already has a report sheet the button UPDATES it in place (same sheet, so plots and
// formulas that read it follow); an edited sheet is never replaced, a new one is added.

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { FitReportResult } from "../../../lib/api/fitReport";
import { dataFingerprint } from "../../../lib/dataFingerprint";
import { FIT_REPORT_PRODUCER, findReportResult, reportColumnProps, reportSheetData } from "../../../lib/fitReportSheet";
import type { CalcResult, Dataset } from "../../../lib/types";
import { replaceBlockedReason } from "../../../lib/committedOutputReopen";
import { commitAnalysisOutput } from "../../../store/analysisOutputCommit";
import { useApp } from "../../../store/useApp";
import type { FittedData } from "../../../store/curveFitSession";
import { Button } from "../../primitives";
import { equationPlain } from "./fitEquationText";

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
    const d = dataset.data;
    const data = reportSheetData({
      sourceName: dataset.name, sheetName: `${model} fit report${d.labels.length > 1 ? ` (${d.labels[fitData.yKey] ?? "y"})` : ""}`, model, equation: equationPlain(model, paramNames), paramNames, weighted, rep,
      xName: fitData.xKey == null ? String(d.metadata?.["x_column_name"] || "x") : (d.labels[fitData.xKey] ?? "x"),
      yName: d.labels[fitData.yKey] ?? "y",
      date: new Date().toISOString().slice(0, 10),
    });
    const replace = existing && !blocked ? existing.id : null;
    commitAnalysisOutput({
      producer: FIT_REPORT_PRODUCER,
      sourceId: dataset.id,
      computedOn: analysisDataFingerprint(dataset),
      settings: { model, yKey: fitData.yKey, params: (result.params as number[] | undefined) ?? [], level: rep.level, output: dataFingerprint(data) },
      output: () => ({
        name: `${dataset.name} — ${model} fit report`,
        data,
        // Read only as a whole (cells still copy and export); Columns > Unprotect sheet lifts it.
        patch: { protectedSheet: true, columnProps: reportColumnProps(data), ...(dataset.workbookId ? { workbookId: dataset.workbookId } : {}), ...(dataset.folderId ? { folderId: dataset.folderId } : {}) },
      }),
      quiet: true,
      ...(replace ? { replace } : {}),
      status: replace ? `updated the report sheet of ${dataset.name}` : `added the report sheet "${dataset.name} — ${model} fit report" to the Library (Undo removes)${blocked ? "; the earlier report sheet was edited, so it was kept" : ""}`,
    });
  };
  return (
    <Button size="sm" disabled={!rep} onClick={write}
      title={existing ? "Rewrite this fit's report worksheet with the numbers shown here" : "Write the report tables as a read-only worksheet that is marked out of date when the fit or its data change"}>
      {existing ? "Update report sheet" : "Report sheet"}
    </Button>
  );
}
