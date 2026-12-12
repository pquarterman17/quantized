// Saved work the Analysis Center search finds besides `analysisResults`: a
// curve fit that lives on a worksheet (`Dataset.fitSpec`) and a generated fit
// report sheet (a worksheet marked `sheet_kind: fit-report`). The Library lists
// both; the result catalog normally mirrors them as an AnalysisResult, and then
// that result is the one hit (searchAnalysisResults indexes its output sheets'
// names too). Only a fit or report sheet WITHOUT such a result (an older
// project, a fit whose catalog record was removed) is listed here, so nothing
// shows twice. Pure: opening one is the caller's (the Library's open gesture).

import { isFitResultForDataset } from "./fitAnalysisResultLive";
import type { AnalysisResult } from "./analysisResult";
import type { Dataset } from "./types";

export interface SavedSheetHit {
  /** The worksheet that holds the fit or is the report. */
  dataset: Dataset;
  role: "fit" | "report-sheet";
  /** What the search lists: "Linear fit · sheet.csv" or the report sheet's own name. */
  name: string;
  /** The type column: "Curve fit" or "Fit report sheet". */
  type: string;
  /** The worksheet the fit was made on (the sheet itself for a fit; unknown for an orphaned report sheet). */
  source: string | null;
}

// Spelled out, not imported from ./reportSheetKind: that module sits in the eager chunk, and each symbol a lazy chunk
// imports from it adds an export to the entry bundle, which has no headroom. Same marker (REPORT_SHEET_KIND).
const isReportSheet = (ds: Dataset): boolean => ds.data.metadata?.["sheet_kind"] === "fit-report";

const lower = (text: string): string => text.toLocaleLowerCase();

/** Fits and report sheets with no catalog result of their own, matching every typed word. */
export function searchSavedSheets(
  datasets: readonly Dataset[],
  results: readonly AnalysisResult[],
  query: string,
): SavedSheetHit[] {
  const terms = lower(query.trim()).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const hits: SavedSheetHit[] = [];
  for (const dataset of datasets) {
    if (isReportSheet(dataset)) {
      if (results.some((result) => result.outputs.some((output) => output.datasetId === dataset.id))) continue;
      hits.push({ dataset, role: "report-sheet", name: dataset.name, type: "Fit report sheet", source: null });
    } else if (dataset.fitSpec?.model) {
      if (results.some((result) => isFitResultForDataset(result, dataset.id))) continue;
      hits.push({ dataset, role: "fit", name: `${dataset.fitSpec.model} fit · ${dataset.name}`, type: "Curve fit", source: dataset.name });
    }
  }
  return hits.filter((hit) => {
    const text = lower([hit.name, hit.type, hit.source ?? "", hit.dataset.fitSpec?.model ?? ""].join(" "));
    return terms.every((term) => text.includes(term));
  });
}
