// Keeps a missing-value code true wherever new numbers come into a dataset that has one (W22). A cell holding a numeric
// code is stored as missing (lib/missingCodes.ts); this module is what stores it so, in two ways:
//
//   1. THE GATE (store/missingGate.ts) calls `sweepDatasets` inside the very state update of EVERY write of `datasets`,
//      before any subscriber sees it. It is the one helper; the writers it covers, found by searching the writers of
//      `data:` in store/ and lib/, are all of these, because they all end in `set` / `useApp.setState`:
//        - typed, pasted, filled and cleared cells (cellEditRun), Set Column Values and every formula recalculation
//          (worksheetColumns, computedColumns, derivedColumnRun, recompute), Text > Number and Format conversions
//          (columnTypeSet, columnTimeFormat, textColumnToTime), mask and unmask (cellMask);
//        - re-import, the live source watch, re-import of several sources, relink (reimport, reimportLive, reimportAll,
//          relinkCommit): a same-shape re-read keeps `columnProps`, so the fresh numbers meet the codes here;
//          a re-read that changes the sheet's shape resets `columnProps` as for every column property (no code, no mask);
//        - corrections apply, reset and automatic recalculation (corrections, recalcDatasets): they start from
//          `raw`, so `raw` is swept too and a code cell is never shifted into a number (-9999 + offset);
//        - rows inserted, deleted, sorted, moved, extracted (cellEditRun, sortRows, rowState, extractRows);
//        - Undo and Redo (history restore), Open, Open Recent, autosave restore, append project (loadWorkspace,
//          appendWorkspace), duplicate and split of a sheet, the fit output writers (fitModelColumns, derived sheets).
//   2. THE SAFETY NET: a subscriber (installed when this chunk loads, which every route that can bring a code in waits
//      for: `workspaceCodec()`, `openPickedFile`, the Missing-value dialog and the Import Wizard) sweeps any write the
//      gate could not see; it never records history.
//
// A sweep reads only a dataset whose `data` (or `raw`) object is new and that has a numeric code: one pass over the
// columns that have one. The same object comes back when nothing changes.

import { applyCodes, codesOf } from "../lib/missingCodes";
import type { DataStruct, Dataset } from "../lib/types";
import { registerSweep } from "./missingGate";
import { useApp } from "./useApp";

const seen = new WeakSet<object>();

const hasNumberCode = (d: Dataset): boolean => !!d.columnProps && Object.values(d.columnProps).some((p) => p.missing?.some((m) => typeof m === "number"));

function sweepStruct(s: DataStruct, d: Dataset): DataStruct {
  if (seen.has(s)) return s;
  let out = s;
  for (const k of Object.keys(d.columnProps ?? {})) {
    const col = Number(k);
    if (col >= 0 && col < s.labels.length) out = applyCodes(out, col, codesOf(d.columnProps, col).numbers);
  }
  seen.add(s);
  seen.add(out);
  return out;
}

/** `d` with its numeric codes applied to `data` and to `raw` (the pre-corrections numbers); the same object when nothing changes. */
export function sweepDataset(d: Dataset): Dataset {
  if (!hasNumberCode(d)) return d;
  const data = sweepStruct(d.data, d);
  const raw = d.raw ? sweepStruct(d.raw, d) : d.raw;
  return data === d.data && raw === d.raw ? d : { ...d, data, ...(raw ? { raw } : {}) };
}

/** Freshly read numbers (a re-import) with `d`'s codes applied: staged BEFORE corrections run, which would shift a code's number. */
export const sweepFresh = (d: Dataset, fresh: DataStruct): DataStruct => (hasNumberCode(d) ? sweepStruct(fresh, d) : fresh);

export const sweepDatasets = (ds: readonly Dataset[]): Dataset[] => ds.map(sweepDataset);

registerSweep(sweepDatasets);

/** Sweep every dataset now (the state is replaced only when one changed). */
export function sweepAll(): void {
  const s = useApp.getState();
  const next = sweepDatasets(s.datasets);
  if (next.some((d, i) => d !== s.datasets[i])) useApp.setState({ datasets: next });
}

let installed = false;

/** The safety net: install the subscriber once, and sweep now. */
export function installMissingSweep(): void {
  if (!installed) {
    installed = true;
    useApp.subscribe((s, prev) => {
      if (s.datasets !== prev.datasets) sweepAll();
    });
  }
  sweepAll();
}

installMissingSweep();
