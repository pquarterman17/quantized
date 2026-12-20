// The error columns of a time-series worksheet. Decompose, Change points and
// ARIMA write the OBSERVED series as their first column; that column is a copy
// of what the tool read, so the source's bound error columns ride along on the
// same rows (unchanged; an ARIMA forecast row has no measurement, so no error).
// The trend, seasonal, remainder, segment-mean, fitted and forecast columns are
// products of a smoother or a model: their uncertainty is not simple, and no
// number is invented for them (the note says so). ACF/PACF and the stationarity
// tests describe the series, not a copy of it, and carry nothing.

import { carryNote, sourceErrors, withCarriedErrors, type CarriedColumn } from "../../../lib/derivedErrorCarry";
import { figureSeedErrorBindings, type ErrorBinding } from "../../../lib/errorRoles";
import type { DataStruct, Dataset } from "../../../lib/types";
import type { TsTab } from "./timeSeriesRun";

const DERIVED: Partial<Record<TsTab, string>> = {
  decompose: "trend, seasonal and remainder carry no error (not propagated through the decomposition)",
  changepoint: "segment mean carries no error (not propagated)",
  arima: "fitted and forecast carry no error (not propagated through the model)",
};

export interface TsErrorCarry { data: DataStruct; errorRoles: ErrorBinding[]; note: string }

/** `out` (the worksheet `tsOutput` built, observed series first) with the source's
 *  error columns appended. `rows` = the rows the tool read (`inputs.data`): they
 *  must be the same length as the observed series or nothing is carried. */
export function carryTimeSeriesErrors(tab: TsTab, ds: Dataset, rows: DataStruct | null, col: number, out: DataStruct, nObserved: number): TsErrorCarry {
  const why = DERIVED[tab];
  if (!why || !figureSeedErrorBindings(ds).length) return { data: out, errorRoles: [], note: "" };
  const aligned = !!rows && rows.values.length === nObserved;
  const found = aligned ? sourceErrors(ds, rows, col, null) : { carried: [], dropped: [] };
  const cols: CarriedColumn[] = found.carried.map((c) => ({
    role: c.role, label: c.label, unit: c.unit,
    // Blank beyond the observed rows (forecast) and wherever the observed value is blank.
    values: out.values.map((row, r) => (r < nObserved && Number.isFinite(row[0]) ? Math.abs(c.values[r]) : Number.NaN)),
  }));
  const { data, errorRoles } = withCarriedErrors(out, cols);
  const mismatch = aligned ? "" : "error columns not carried: their rows could not be matched to the series";
  return { data, errorRoles, note: [carryNote(found, "kept unchanged on the observed series"), mismatch, why].filter(Boolean).join("; ") };
}
