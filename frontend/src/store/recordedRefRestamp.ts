// Saved peak tables and the results that point at them across a row edit (pass 24 U2).
//
// A row insert or delete rewrites a saved peak table's recorded rows (store/recordedRangeShift) and a saved fit's. Two
// fingerprints then no longer match although nothing the table or fit read has changed:
//   * the peak table's own DATA fingerprint (`provenance.fingerprint`, lib/peakTableFreshness) hashes the rows it read by
//     position, so a delete outside them read as "the data it was fitted on has changed";
//   * a result's `settingsRef.fingerprint` is the digest of the record it points at (lib/resultInputsRecord), and the
//     record was just rewritten, so the result read "Record changed" with every field unavailable.
// Both are stamped again here, but only for what was FRESH before the edit: a table already stale, a record already
// changed, and a table that lost one of its rows keep the fingerprint they had, so they still read as changed. A table
// recorded without rows (the whole view) is never stamped: any row edit changes what it read.
// A fresh peak table's result also records its INPUTS (rows included out of total, the X range: lib/resultInputsRecord).
// The shift moved the rows those counts describe, so they are restated here from the shifted sheet, in the same step,
// for exactly the results that are stamped fresh (the record then still describes the table's own data). Any other
// result keeps what it recorded: that is what its computation saw.
// Two steps around the caller's shift, kept out of recordedRangeShift (reached from the eager store) because the digest
// code is not: this module loads with the lazy cell-edit chunk.

import type { AnalysisResult } from "../lib/analysisResult";
import type { RowEdit } from "../lib/recordedRangeShift";
import { peakResultInputs } from "../lib/peakAnalysisResult";
import { peakDataFingerprint, peakTableMatchesData } from "../lib/peakTableFreshness";
import { INPUTS_PARAM, recordFingerprint, referencedRecordState } from "../lib/resultInputsRecord";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

// Loaded beside this chunk, not with it: it takes a fit's out-of-date mark off again when an edit left everything the fit read
// alone (store/fitStaleSettle.ts), and installs itself on load. A dynamic import keeps its replay code out of the preload list.
void import("./fitStaleSettle").catch(() => { /* not loaded: the marks simply stay, the safe side */ });

/** What was fresh before the edit. */
export interface FreshRecords {
  /** The sheet's peak table read rows that the edit leaves alone, and matched the data before it. */
  peaks: boolean;
  /** Ids of the results whose recorded fit or peak table was current. */
  results: ReadonlySet<string>;
}

export function restampBeforeRowEdit(before: Dataset, edit: RowEdit): FreshRecords {
  const table = before.peakTable;
  const ids = table?.provenance.rowIds;
  const kept = !!ids && !(edit.kind === "delete" && ids.some((row) => edit.deleted.has(row)));
  const peaks = !!table && kept && table.provenance.fingerprint !== null && peakTableMatchesData(table, before);
  const { datasets, analysisResults } = useApp.getState();
  const results = analysisResults.filter((r) => {
    const ref = r.settingsRef;
    return !!ref && ref.datasetId === before.id && (ref.field === "fitSpec" || ref.field === "peakTable") && !!ref.fingerprint
      && referencedRecordState(r, datasets) === "current";
  }).map((r) => r.id);
  return { peaks, results: new Set(results) };
}

/** After the caller's shift: stamp what was fresh. `before` is the sheet as it was; the store holds the new one. */
function inputXKey(item: unknown, d: Dataset): number | null | undefined {
  const rec = (item ?? {}) as { xLabel?: unknown; xUnit?: unknown; xRange?: unknown };
  if (typeof rec.xLabel !== "string") return Array.isArray(rec.xRange) ? null : undefined;
  const at = d.data.labels.flatMap((label, i) => (label === rec.xLabel && (d.data.units[i] ?? "") === rec.xUnit ? [i] : []));
  return at.length === 1 ? at[0] : null;
}

/** The result with its recorded inputs restated from the (shifted) sheet; unchanged when it has none or they do not apply. */
function restatedInputs(r: AnalysisResult, d: Dataset | undefined): AnalysisResult {
  const old = r.parameters?.[INPUTS_PARAM] as { total?: number; items?: { datasetId?: string }[] } | undefined;
  const table = d?.peakTable;
  if (!d || !table || old?.total !== 1 || old.items?.length !== 1 || old.items[0]?.datasetId !== d.id) return r;
  const next = peakResultInputs(d, table, inputXKey(old.items[0], d));
  return next === undefined ? r : { ...r, parameters: { ...r.parameters, [INPUTS_PARAM]: next } };
}

export function restampAfterRowEdit(before: Dataset, fresh: FreshRecords): void {
  const s = useApp.getState();
  const datasets = s.datasets.map((d) => {
    const table = d.id === before.id ? d.peakTable : undefined;
    const rows = table?.provenance.rowIds;
    if (!fresh.peaks || !table || !rows) return d;
    return { ...d, peakTable: { ...table, provenance: { ...table.provenance, fingerprint: peakDataFingerprint(d, rows) } } };
  });
  const results = s.analysisResults.map((r) => {
    const ref = r.settingsRef;
    if (!ref || !fresh.results.has(r.id) || (ref.field !== "fitSpec" && ref.field !== "peakTable")) return r;
    const owner = datasets.find((d) => d.id === ref.datasetId);
    const fingerprint = recordFingerprint(ref.field, owner?.[ref.field]);
    const stamped = fingerprint && fingerprint !== ref.fingerprint ? { ...r, settingsRef: { ...ref, fingerprint } } : r;
    return ref.field === "peakTable" && fresh.peaks && ref.datasetId === before.id ? restatedInputs(stamped, owner) : stamped;
  });
  const sameDatasets = datasets.every((d, i) => d === s.datasets[i]);
  const sameResults = results.every((r, i) => r === s.analysisResults[i]);
  if (sameDatasets && sameResults) return;
  useApp.setState({ ...(sameDatasets ? {} : { datasets }), ...(sameResults ? {} : { analysisResults: results }) });
}
