// The cell-looks command (lib/cellLooks.ts): colours, bold, italic and alignment of cells, columns and rows. Loaded with
// the worksheet pane (a lazy chunk). View-only like the conditional formats: values, plots, fits and formulas never read
// a look, so there is no `touchDataset`; only the dataset's private looks sidecar moves. A look edit is a `datasets`
// change, so ONE undo step covers it with no new snapshot field. Refused on a re-derived sheet (its data is rebuilt by
// the recalculation) and deferred on a lazy (pending) book, exactly as a cell edit is.

import { type Look, type LookPatch, type LookTarget, looksOf, resolveLook, withCellLooks, withLooks } from "../lib/cellLooks";
import type { NoteClip } from "../lib/cellNotesClip";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { resolvePendingEdit } from "./pendingEdit";
import { useApp } from "./useApp";

const get = useApp.getState;

/** Apply `patch` (null clears) to `target` of dataset `id`. Returns how many look records changed. */
export function setLooks(id: string, target: LookTarget, patch: LookPatch | null, label = "cell look"): number {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return 0;
  if (isRederived(ds)) {
    get().setStatus(editRefusalNotice(ds), "danger");
    return 0;
  }
  if (resolvePendingEdit(get, ds, "formatting cells", () => void setLooks(id, target, patch, label))) return 0;
  const res = withLooks(ds.data.metadata ?? {}, target, patch);
  if (res.refused) get().setStatus(`look not applied: ${res.refused}`, "danger");
  if (res.changed === 0) return 0;
  get().recordHistory(patch === null ? "clear look" : label);
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: res.metadata } } : d)),
  }));
  get().setStatus(patch === null ? "look cleared" : "look applied — display and Excel export only, the data is unchanged");
  return res.changed;
}

/** Write exact cell looks into dataset `id` with NO history entry of its own: the caller's cell edit (a paste or a cut)
 *  owns the undo step, so one Undo reverts the values and their looks together. */
function writeCells(id: string, cells: readonly { row: number; col: number; look: Look | null }[]): number {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds || isRederived(ds)) return 0;
  // A paste or cut on a lazy book is deferred by its own cell edit; this is the write's guard (store/pendingEdit.ts).
  if (resolvePendingEdit(get, ds, "formatting cells", () => void writeCells(id, cells))) return 0;
  const res = withCellLooks(ds.data.metadata ?? {}, cells);
  if (res.changed === 0) return 0;
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: res.metadata } } : d)) }));
  return res.changed;
}

/** A cut: the cut cells give up the looks set on them (a row or column look still shows; the paste record carries the shown look). */
export function clearLooks(id: string, cells: readonly { row: number; col: number }[]): number {
  return writeCells(id, cells.map((c) => ({ ...c, look: null })));
}

/** An in-app paste: each pasted cell takes the look its copied cell SHOWED, and an unformatted source cell clears the
 *  destination's own look (the same rule the notes follow). */
export function pasteLooks(
  id: string,
  clip: NoteClip,
  edits: readonly { row: number; col: number }[],
  targets: readonly number[],
  anchorCol: number,
  grid: readonly (readonly string[])[],
): void {
  if (clip.rows.length !== grid.length || grid.some((r) => r.length !== clip.cols.length)) return;
  const source = looksOf(clip.metadata);
  const targetIndex = new Map(targets.map((r, i) => [r, i]));
  const cells: { row: number; col: number; look: Look | null }[] = [];
  for (const e of edits) {
    const i = targetIndex.get(e.row);
    const j = e.col - anchorCol;
    if (i === undefined || j < 0 || j >= clip.cols.length) continue;
    cells.push({ ...e, look: resolveLook(source, clip.rows[i], clip.cols[j]) ?? null });
  }
  writeCells(id, cells);
}
