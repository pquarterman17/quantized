// The awaiting half of a single re-import (store/reimport.ts's `runReimport`):
// read the file, then stage it against the dataset AS IT IS WHEN THE READ
// LANDS, never the object captured before the await. Loads with the on-demand
// re-import chunk (store/reimportLazy.ts).
//
// What happens to work done while the file was being read:
//  - Corrections applied or reset meanwhile are honoured: the merge is staged
//    from the live dataset, so `raw` is the new file's data and `data` is that
//    raw under the corrections the dataset records.
//  - Hand edits to the data are replaced by the file's data, as a re-import
//    over earlier edits does. The status line says so, and the one undo step
//    (recorded at commit, so it holds those edits) brings them back. They are
//    told from a corrections change by the source rows (`raw`, else the base
//    columns of `data`), which only an edit alters.
//  - Removal, a different source path or another project opened: nothing is
//    written and the re-import reports why.

import { baseColumns } from "../lib/formula";
import { resolveFreshData } from "../lib/reimport";
import type { DataStruct, Dataset } from "../lib/types";
import { computeReimportMerge, type ReimportMerge } from "./reimport";
import type { AppState } from "./useApp";

const sourceRows = (ds: Dataset): DataStruct => ds.raw ?? baseColumns(ds.data, ds.formulas?.length ?? 0);

const sameNumbers = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

function cellsEdited(before: Dataset, live: Dataset): boolean {
  if (before.pending || live.data === before.data) return false;
  const a = sourceRows(before);
  const b = sourceRows(live);
  return !sameNumbers(a.time, b.time) || a.values.length !== b.values.length || !a.values.every((row, i) => sameNumbers(row, b.values[i]));
}

/** What the status line adds about work done on the dataset during the read. */
function meanwhileNote(before: Dataset, live: Dataset): string {
  const edited = cellsEdited(before, live) ? "; data edits made while the file was read were replaced (Undo restores them)" : "";
  const corrected = live.corrections !== before.corrections ? "; the corrections change made while the file was read is kept" : "";
  return edited + corrected;
}

/** Staging awaits too (corrections run on the backend); give up if it keeps moving. */
const MAX_ROUNDS = 3;

export async function stageAgainstLive(
  get: () => AppState,
  before: Dataset, // as it was when the user asked
  fetchFresh: () => Promise<DataStruct>,
): Promise<{ ds: Dataset; merge: ReimportMerge; note: string }> {
  const live = (): Dataset | undefined => get().datasets.find((d) => d.id === before.id);
  const epoch = get().docEpoch; // read before the first await below
  const fresh = await fetchFresh();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const ds = live();
    if (!ds || get().docEpoch !== epoch) throw new Error("the dataset was removed or another project was opened while its file was being read");
    if (ds.source?.path !== before.source?.path) throw new Error("the dataset's source changed while its file was being read");
    const merge = await computeReimportMerge(get, ds, await resolveFreshData(ds, fresh));
    if (live() !== ds) continue;
    return { ds, merge, note: meanwhileNote(before, ds) };
  }
  throw new Error("the dataset kept changing while its file was being read; try again");
}
