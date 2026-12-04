// Keeps a missing-value code true wherever new numbers come into a dataset that has one (W22). A cell holding a numeric
// code is stored as missing (lib/missingCodes.ts); this module stores it so, through the gate:
//
//   THE GATE (store/missingGate.ts) calls `sweepDatasets` inside the very state update of EVERY write of `datasets`,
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
//   There is no second path (no subscriber): `set` and `useApp.setState` are the only ways in, both are gated, and a
//   second one would hide a writer that bypasses them. This chunk loads before a code can exist (`workspaceCodec()`,
//   `openPickedFile`, the Missing-value dialog, the Import Wizard), and it imports no store, so it loads in any test.
//
// A sweep reads only a dataset whose `data` (or `raw`) object is new and that has a numeric code: one pass over the
// columns that have one. The same object comes back when nothing changes.

import { complexPart, realLabel, withComplexTypes } from "../lib/complexColumn";
import { complexFromOrigin } from "../lib/complexImport";
import { applyCodes, codesOf } from "../lib/missingCodes";
import type { DataStruct, Dataset } from "../lib/types";
import { registerSweep } from "./missingGate";
import { toast } from "./toasts";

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
function sweepCodes(d: Dataset): Dataset {
  if (!hasNumberCode(d)) return d;
  const data = sweepStruct(d.data, d);
  const raw = d.raw ? sweepStruct(d.raw, d) : d.raw;
  return data === d.data && raw === d.raw ? d : { ...d, data, ...(raw ? { raw } : {}) };
}

const partsDone = new WeakSet<object>();

/** The part columns of complex columns (store/complexOps.ts), made current: Im, |Z| and the phase of the cells as they are now. */
function refreshParts(d: Dataset): Dataset {
  const parts = Object.entries(d.columnProps ?? {}).filter(([, p]) => p.part);
  if (parts.length === 0 || partsDone.has(d.data)) return d;
  let values: number[][] | null = null;
  for (const [k, p] of parts) {
    const col = Number(k);
    const src = d.data.labels.indexOf(realLabel(p.part!.of));
    if (src < 0 || d.columnProps?.[src]?.type !== "complex") continue; // its complex column is gone or renamed: the column stays as it is
    const now = complexPart(d.data, src, p.part!.part);
    now.forEach((v, r) => {
      if (Object.is(d.data.values[r]?.[col], v)) return;
      values ??= d.data.values.slice();
      if (values[r] === d.data.values[r]) values[r] = values[r].slice();
      values[r][col] = v;
    });
  }
  const data = values ? { ...d.data, values } : d.data;
  partsDone.add(d.data);
  partsDone.add(data);
  return data === d.data ? d : { ...d, data };
}

/** An Origin book's complex columns (`metadata.origin_complex_imaginary`, lib/complexImport.ts) made complex columns the moment
 *  the data land, so no reader ever sees the raw form (the real part under the name J): a lazy book waits for its data (`pending`).
 *  A column whose imaginary sidecar has no `type` (a shape-changing re-import resets the column props) gets it back. A conversion
 *  that kept a real number masked or left an imaginary number out says so in a toast; a clean one is silent. */
function convertComplex(d: Dataset): Dataset {
  if (d.pending != null) return d;
  const r = d.data.metadata?.["origin_complex_imaginary"] ? complexFromOrigin(d) : null;
  if (r && (r.maskedReal || r.droppedImaginary)) {
    const kept = r.maskedReal ? `${r.maskedReal} real number${r.maskedReal === 1 ? "" : "s"} without an imaginary partner masked, not lost` : "";
    const lost = r.droppedImaginary ? `${r.droppedImaginary} imaginary number${r.droppedImaginary === 1 ? "" : "s"} without a real part not kept` : "";
    toast(`"${d.name}": complex column${r.columns === 1 ? "" : "s"} read — ${[kept, lost].filter(Boolean).join("; ")}`, lost ? "danger" : "info");
  }
  return withComplexTypes(r ? r.ds : d);
}

/** `d` with its numeric codes applied, its Origin complex columns converted and its part columns current; the same object when nothing changes. */
export const sweepDataset = (d: Dataset): Dataset => refreshParts(sweepCodes(convertComplex(d)));

/** Freshly read numbers (a re-import) with `d`'s codes applied: staged BEFORE corrections run, which would shift a code's number. */
export function sweepFresh(d: Dataset, fresh: DataStruct): DataStruct {
  // A fresh read of an Origin book is converted to complex columns BEFORE the shape check and the corrections see it.
  const cx = fresh.metadata?.["origin_complex_imaginary"] ? complexFromOrigin({ id: d.id, name: d.name, data: fresh }) : null;
  const data = cx ? cx.ds.data : fresh;
  return hasNumberCode(d) ? sweepStruct(data, d) : data;
}

/** The same array when no dataset changes: a write that brings no code must not look like a new `datasets` to anyone. */
export function sweepDatasets(ds: readonly Dataset[]): Dataset[] {
  const next = ds.map(sweepDataset);
  return next.some((d, i) => d !== ds[i]) ? next : (ds as Dataset[]);
}

registerSweep(sweepDatasets);
