// The merged-cells commands (lib/cellMerges.ts): merge a block, merge equal neighbours in a column, unmerge. DISPLAY only, like
// the looks: values, plots, fits and formulas never read a merge, so there is no `touchDataset`; only the private sidecar moves, in
// ONE undo step. Refused on a re-derived sheet and deferred on a lazy (pending) book, as a cell edit is. Loaded with the pane.

import { categoricalLevels, labelForCode } from "../lib/categorical";
import { withEqualNeighbours, withMerge, withoutMerge, type MergeResult } from "../lib/cellMerges";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { resolvePendingEdit } from "./pendingEdit";
import { useApp } from "./useApp";

const get = useApp.getState;

function apply(id: string, label: string, run: (metadata: Record<string, unknown>, ds: NonNullable<ReturnType<typeof find>>) => MergeResult, again: () => void, done: (n: number) => string): number {
  const ds = find(id);
  if (!ds) return 0;
  if (isRederived(ds)) {
    get().setStatus(editRefusalNotice(ds), "danger");
    return 0;
  }
  if (resolvePendingEdit(get, ds, "merging cells", again)) return 0;
  const res = run(ds.data.metadata ?? {}, ds);
  if (res.refused) get().setStatus(`not merged: ${res.refused}`, "danger");
  if (res.changed === 0) return 0;
  get().recordHistory(label);
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: res.metadata } } : d)) }));
  get().setStatus(done(res.changed));
  return res.changed;
}
const find = (id: string) => get().datasets.find((d) => d.id === id);

/** Merge the cells `cols` x `rows` (source rows, as the selection lists them) into one. */
export function mergeCells(id: string, cols: readonly number[], rows: readonly number[]): number {
  return apply(id, "merge cells", (m) => withMerge(m, cols, rows), () => void mergeCells(id, cols, rows), () => "cells merged — display only, every cell keeps its value");
}

/** Merge each run of equal neighbours in column `col`. */
export function mergeEqualNeighbours(id: string, col: number): number {
  return apply(
    id,
    "merge equal neighbours",
    (m, ds) => {
      const levels = col >= 0 ? categoricalLevels(ds.data, col) : null;
      // Equal means the same shown value: a level's name, else the stored number (a blank cell never merges).
      const text = (r: number): string => {
        const v = col < 0 ? ds.data.time[r] : ds.data.values[r]?.[col];
        if (v === undefined || Number.isNaN(v)) return "";
        return levels ? (labelForCode(levels, v) ?? "") : String(v);
      };
      return withEqualNeighbours(m, col, ds.data.time.map((_, r) => text(r)));
    },
    () => void mergeEqualNeighbours(id, col),
    (n) => `${n} block${n === 1 ? "" : "s"} of equal neighbours merged — display only, every cell keeps its value`,
  );
}

/** Unmerge every block that holds one of the cells. */
export function unmergeCells(id: string, cols: readonly number[], rows: readonly number[]): number {
  return apply(id, "unmerge cells", (m) => withoutMerge(m, cols, rows), () => void unmergeCells(id, cols, rows), (n) => `${n} merged block${n === 1 ? "" : "s"} unmerged`);
}
