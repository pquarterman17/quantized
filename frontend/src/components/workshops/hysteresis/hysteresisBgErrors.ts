// The error columns of a hysteresis background-subtracted loop. The output is a
// one-moment worksheet whose rows are the analysis-view rows (the chosen fit
// range blanks the moment on the rows it left out, a gap stays a gap), so the
// source's bound error columns are read on those SAME rows and written next to
// the moment. Subtracting the fitted line and the centring offset shifts the
// moment and leaves each point's own error as measured (x is unchanged too);
// the fit's own uncertainty is NOT included. A row whose corrected moment is
// blank has a blank error: an error bar never outlives its point.

import { ROW_POLICY, resolveAnalysisInputs } from "../../../lib/analysisInputs";
import { carryNote, sourceErrors, withCarriedErrors, type CarriedColumn } from "../../../lib/derivedErrorCarry";
import { figureSeedErrorBindings, type ErrorBinding } from "../../../lib/errorRoles";
import type { DataStruct, Dataset } from "../../../lib/types";
import { liveCurveRows } from "../../../store/curveRowsLive";

export interface HysteresisErrorCarry {
  data: DataStruct;
  errorRoles: ErrorBinding[];
  /** Status-line wording for what happened to the source's error columns ("" when it had none). */
  note: string;
}

/** `base` (the moment as column 0, `base.time` the output's X) with the source's
 *  error columns appended on the same rows. Fails closed: when the rows the
 *  tool read cannot be re-resolved or do not line up with `base`, no error
 *  column is written and the note says so. */
export function carryHysteresisErrors(
  ds: Dataset, ownKey: number | null, yKey: number, base: DataStruct,
): HysteresisErrorCarry {
  const view = resolveAnalysisInputs({
    datasets: [ds], activeId: ds.id, xKey: ownKey, yKeys: [yKey], policy: ROW_POLICY.analysisView, curveRows: liveCurveRows(),
  });
  const aligned = view.ok && view.data.values.length === base.values.length;
  const found = aligned ? sourceErrors(ds, view.data, yKey, ownKey) : { carried: [], dropped: [] };
  const cols: CarriedColumn[] = found.carried.map((c) => ({
    role: c.role, label: c.label, unit: c.unit,
    values: c.values.map((v, r) => (Number.isFinite(base.values[r][0]) ? Math.abs(v) : Number.NaN)),
  }));
  const { data, errorRoles } = withCarriedErrors(base, cols);
  const lost = !aligned && sourceHasErrors(ds)
    ? "error column dropped: its rows could not be matched to the corrected moment"
    : "";
  const note = [carryNote(found, "kept unchanged (background fit uncertainty not included)"), lost].filter(Boolean).join("; ");
  return { data, errorRoles, note };
}

const sourceHasErrors = (ds: Dataset): boolean => figureSeedErrorBindings(ds).length > 0;
