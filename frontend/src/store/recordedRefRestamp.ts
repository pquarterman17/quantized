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
// Two steps around the caller's shift, kept out of recordedRangeShift (reached from the eager store) because the digest
// code is not: this module loads with the lazy cell-edit chunk.

import type { RowEdit } from "../lib/recordedRangeShift";
import { peakDataFingerprint, peakTableMatchesData } from "../lib/peakTableFreshness";
import { recordFingerprint, referencedRecordState } from "../lib/resultInputsRecord";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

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
    const fingerprint = recordFingerprint(ref.field, datasets.find((d) => d.id === ref.datasetId)?.[ref.field]);
    return fingerprint && fingerprint !== ref.fingerprint ? { ...r, settingsRef: { ...ref, fingerprint } } : r;
  });
  const sameDatasets = datasets.every((d, i) => d === s.datasets[i]);
  const sameResults = results.every((r, i) => r === s.analysisResults[i]);
  if (sameDatasets && sameResults) return;
  useApp.setState({ ...(sameDatasets ? {} : { datasets }), ...(sameResults ? {} : { analysisResults: results }) });
}
