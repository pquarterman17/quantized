// Which worksheets are fit report sheets (lib/fitReportSheet.ts). Tiny and dependency free: the Library's open
// gesture asks it (store/datasetSelection.ts), so a report opens as a worksheet and never as a plot of its columns.

import type { Dataset } from "./types";

/** The marker the report sheet's data carries (`metadata.sheet_kind`). */
export const REPORT_SHEET_KIND = "fit-report";

export const isReportSheet = (ds: Pick<Dataset, "data"> | undefined): boolean => ds?.data.metadata?.["sheet_kind"] === REPORT_SHEET_KIND;
