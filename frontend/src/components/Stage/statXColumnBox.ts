// An Origin box page that plots the sheet's X column (OverallError `Graph6` to `Graph9`: column A is the first box, then B and C).
// The Y list cannot hold X (`effectiveChannels` drops it), so the page seeds `Dist2Extra.xBox`: the dataset, the X column's place among
// the plotted columns and the two plotted columns it stood between, all by short name. The stage draws it there as channel -1 (every grouping reader
// already takes -1 for the X column), and only while all of that still holds: another dataset in the window, or other picked Y
// columns, do not get the box. The user takes it out with `xBoxHidden` (`StatPageMarksControls`, one undo entry).
//
// Fail closed: only a per-channel box / violin / strip plot, never twice, never past the list.

import type { Dist2Extra } from "../../lib/statDist2Extra";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { channelsOf } from "../../lib/statPageMarks";

/** `plotted` with the X column (-1) inserted where the page had it, or `plotted` itself. */
export function withXBox(plotted: readonly number[], mode: string | undefined, extra: Dist2Extra | undefined, dsId: string | undefined, metadata?: Record<string, unknown>): readonly number[] {
  const e = extra ? cleanDist2Extra(extra) : undefined;
  const x = e?.xBox;
  if (!x || e?.xBoxHidden || x.ds !== dsId || (mode !== "box" && mode !== "violin" && mode !== "strip")) return plotted;
  if (x.at > plotted.length || plotted.includes(-1)) return plotted;
  if (String(metadata?.x_column_name ?? "") !== x.x) return plotted; // another column is X now
  const around = (name: string | null) => (name === null ? null : channelsOf(metadata, [name])[0]);
  if ((plotted[x.at - 1] ?? null) !== around(x.left) || (plotted[x.at] ?? null) !== around(x.right)) return plotted; // other columns around it
  return [...plotted.slice(0, x.at), -1, ...plotted.slice(x.at)];
}
