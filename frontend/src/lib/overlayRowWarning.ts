// Warn before a hand-built overlay gets very large.
//
// A live graph (`Dataset.linkedCurves`, lib/linkedCurves.ts) holds an assembled
// COPY of its sources' rows: one block per distinct (source, X), so a 1M-row
// overlay roughly doubles the workspace. Autosave stores the whole workspace
// as one IndexedDB record that the browser refuses past ~127 MB
// (lib/autosaveSizeHint.ts), so past a few hundred thousand overlaid rows the
// autosave of that workspace can start to fail. Nothing about saving changes:
// the user is told before the graph is built, and may continue or cancel.
//
// Pure counting here (same block rule as `assembleLinkedCurves`, without
// building a row); the question is asked through the shared confirm dialog.

import { askConfirm } from "../store/confirmDialog";
import { IDB_VALUE_LIMIT_BYTES } from "./autosaveSizeHint";
import type { Dataset, LinkedCurve } from "./types";

/** The overlay size (total rows across its blocks) past which the warning is shown. */
export const OVERLAY_WARN_ROWS = 300_000;

/** A change smaller than this never warns on its own: adding a 50-row curve to
 *  a graph that is already large is not what tips the workspace. */
export const OVERLAY_WARN_MIN_GROWTH = 10_000;

/** Rows `curves` would hold as one graph: each distinct (source, X) is one
 *  block of the source's rows; a curve whose source or column is gone has none. */
export function overlayRowTotal(curves: readonly LinkedCurve[], datasets: readonly Dataset[]): number {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const seen = new Set<string>();
  let total = 0;
  for (const c of curves) {
    const ds = byId.get(c.datasetId);
    const width = ds?.data.labels.length ?? 0;
    if (!ds || c.yKey < 0 || c.yKey >= width || (c.xKey !== null && (c.xKey < 0 || c.xKey >= width))) continue;
    const key = `${c.datasetId}#${c.xKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    total += ds.data.time.length;
  }
  return total;
}

/** The row total to warn about when changing a graph from `before` to `after`
 *  curves, or null when no warning is due: the result must pass
 *  `OVERLAY_WARN_ROWS` AND the change must add `OVERLAY_WARN_MIN_GROWTH` rows
 *  or more. `before` is empty for a graph being built for the first time. */
export function overlayWarnRows(
  before: readonly LinkedCurve[],
  after: readonly LinkedCurve[],
  datasets: readonly Dataset[],
): number | null {
  const rows = overlayRowTotal(after, datasets);
  if (rows <= OVERLAY_WARN_ROWS) return null;
  return rows - overlayRowTotal(before, datasets) >= OVERLAY_WARN_MIN_GROWTH ? rows : null;
}

/** The warning's text for an overlay of `rows` rows. */
export function overlayWarnMessage(rows: number): string {
  const limitMb = Math.round(IDB_VALUE_LIMIT_BYTES / (1024 * 1024));
  return (
    `This graph will hold about ${rows.toLocaleString("en-US")} rows. A graph keeps its own copy of its sources' rows, ` +
    `so the workspace grows by about that much, and autosave can only store about ${limitMb} MB of workspace. ` +
    `Autosave may fail for this workspace (the status bar will say so); File ▸ Save workspace still saves it. ` +
    `Build the graph anyway?`
  );
}

/** Ask before building/growing an overlay; true = go ahead. No warning due
 *  answers true without asking. */
export async function confirmLargeOverlay(
  before: readonly LinkedCurve[],
  after: readonly LinkedCurve[],
  datasets: readonly Dataset[],
): Promise<boolean> {
  const rows = overlayWarnRows(before, after, datasets);
  if (rows === null) return true;
  return askConfirm("Very large overlay", overlayWarnMessage(rows), "Continue");
}
