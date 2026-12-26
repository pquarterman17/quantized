// The half of lib/rowstate.ts that only lazy chunks call (row actions, fits,
// exports, imports): re-exported there, so importers are unchanged (bundle diet).

import { droppedRows, pruneExcluded, withOriginExclusions } from "./rowstate";
import type { DataStruct, Dataset } from "./types";

/** Toggle `row` in an exclusion list, returning a new sorted, de-duped array. */
export function toggleExcluded(current: readonly number[] | undefined, row: number): number[] {
  const set = new Set(current);
  if (set.has(row)) set.delete(row);
  else set.add(row);
  return [...set].sort((a, b) => a - b);
}

/** Exclude every row NOT in `rows` ("Keep only selected" — #50 bulk action),
 *  given `n` total rows. Returns undefined (no exclusion) when every row is
 *  kept. */
export function keepOnlyExcluded(rows: readonly number[], n: number): number[] | undefined {
  const keep = new Set(rows);
  const excluded: number[] = [];
  for (let r = 0; r < n; r++) if (!keep.has(r)) excluded.push(r);
  return excluded.length ? excluded : undefined;
}

/** `data` after `liveDataset`'s row-drop state (manual exclusion + the local
 *  Data Filter) is applied, or `data` UNCHANGED when there is no live dataset
 *  bound (a frozen/document-only export). The one substitution every export
 *  path that builds a wire payload from a dataset's raw `data` must make so a
 *  screen-hidden row can never reach an export — shared by
 *  `lib/figureSpecFacets.ts`'s facet partition (FIGURE_AUTHORING_WORKFLOW_PLAN
 *  fix-round C2) and `lib/figureSpec.ts`'s flat series build (the same plan's
 *  long-open flat-path gap), so the two can never drift onto two different
 *  pruning paths. `data` need not be `liveDataset.data` verbatim — a caller
 *  may pass a request-local relabeled copy (`figureSpec.ts`'s `seriesLabels`
 *  overlay); only `droppedRows` reads `liveDataset` itself. */
export function pruneToLiveDataset(data: DataStruct, liveDataset: Dataset | null | undefined): DataStruct {
  return liveDataset ? pruneExcluded(data, droppedRows(liveDataset)) : data;
}

/** Expand a pruned-length array back to full row count: each value at its kept
 *  original-row index, null elsewhere. Realigns a fit computed on the analysis
 *  subset with the full-length plot x (which keeps excluded rows as gaps), so
 *  the overlay stays in register in "grey" mode. */
export function expandToFull(
  pruned: readonly (number | null)[],
  kept: readonly number[],
  n: number,
): (number | null)[] {
  const full: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < kept.length && i < pruned.length; i++) full[kept[i]] = pruned[i];
  return full;
}

/** `withOriginExclusions` as a new dataset's field patch (`{}` when none). */
export function originExclusionPatch(data: DataStruct): Pick<Dataset, "excludedRows"> {
  const rows = withOriginExclusions(data);
  return rows ? { excludedRows: rows } : {};
}
