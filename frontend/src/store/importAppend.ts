// IMPORT-APPEND (gap #47), extracted from store/useApp.ts (audit P4.1, the
// eleventh domain — store-size ratchet, MAIN_PLAN #2). Composed into the ONE
// useApp store like ./recalcEngine: `useApp` spreads
// `createImportAppendSlice(get)` into the store, so every
// `getState().importFilesAppended(files)` call keeps working. A code
// boundary, not a second store.
//
// WHAT THIS MODULE OWNS: `importFilesAppended` — import ≥2 files and
// concatenate them row-wise into ONE dataset, the alternative to
// importFiles' N-separate-datasets result for a same-shape multi-file series
// (e.g. a scan split across daily files). It never produces a dead import:
// an Origin multi-workbook file (`data.books`), an upload failure, a
// column-count mismatch (mergeDatasets's guard) or a declined unit/name
// review (P2.5) all degrade to `importFiles(files, { bypassGuard: true })`
// — N separate datasets — with an explanatory toast. `bypassGuard` because
// commands/fileCommands.ts's "import-append" already holds the double-import
// guard for this whole call (review finding 5).
//
// Contract: the clean path lands through `addDataset` (one "add dataset" undo
// step), pushes one recent per file, records a typed `import` macro step and
// sets status + an ok toast to the same line.
//
// WHAT IT MUST NOT IMPORT: nothing from `../components`, no React. ./useApp
// is TYPE-only, so the runtime graph stays one-directional (useApp -> here).
// lib/transformRun stays a lazy import (bundle ratchet).
//
// Characterization tests: store/importAppend.characterization.test.ts —
// written green against the pre-extraction useApp.ts and unchanged by the
// move. useApp.test.ts's "importFilesAppended" block covers the fallback's
// N-dataset result end to end.

import { moreActions } from "./moreActionsLazy";
import type { AppendRunOptions } from "./importAppendRun";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export interface ImportAppendSlice {
  // Import ≥2 files and concatenate them row-wise into ONE dataset (gap #47) —
  // the alternative to importFiles' N-separate-datasets result, for same-shape
  // multi-file series (e.g. a scan split across daily files). Falls back to
  // importFiles (separate datasets + a toast) on a shape mismatch or an Origin
  // multi-workbook file, so it never produces a dead import.
  //
  // `opts.signal` cancels: nothing lands and nothing degrades to separate
  // imports (a cancel is not a failure); `opts.onProgress(i, total, name)`
  // fires before each upload, i being the 1-based file about to upload.
  importFilesAppended: (files: File[], opts?: AppendRunOptions) => Promise<void>;
}

// The action itself is in store/importAppendLaterRun.ts (only lazy chunks call it).
// It takes only `get`: every write goes through addDataset/setStatus/pushRecent.
// The upload/merge body, store/importAppendRun.ts, loads on the first append
// (bundle diet slice 16). A body that will not load keeps this action's
// contract: the files land as separate datasets with a danger toast, like
// every other degrade. A failed load is not cached, so the next append
// retries it.
export function createImportAppendSlice(set: SliceSet, get: SliceGet): ImportAppendSlice {
  const later = moreActions(set, get);
  return {
    // Actions only lazy chunks call (store/moreActionsLazy.ts). Only this slice's own: a whole
    // spread would overwrite the wrappers other slices put around their proxies.
    importFilesAppended: later.importFilesAppended,
  };
}
