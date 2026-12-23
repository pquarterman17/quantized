// The worksheet position of what a statistical test reads: the bridge from the shared input contract
// (lib/analysisInputs) to the SPC subgroup rule (lib/spcSubgroups). Only the tool's ROW RANGE anchors the
// subgroups; selected rows, a curve's drawn rows and dropped rows only leave gaps in them.

import type { AnalysisInputsResolved } from "./analysisInputs";
import type { TestRows } from "./spcSubgroups";

export const testRowsOf = (i: Pick<AnalysisInputsResolved, "rowIds" | "rowRange" | "totalRows" | "dataset">): TestRows =>
  ({ ids: i.rowIds, from: i.rowRange?.from ?? 0, to: i.rowRange?.to ?? i.totalRows - 1, sheet: i.dataset.id });
