// The sheet's X column drawn as a box. Two ways to have one:
//
//  - An Origin box page that plots the sheet's X column (OverallError `Graph6` to `Graph9`: column A is the first box, then B and C).
//    The Y list cannot hold X (`effectiveChannels` drops it), so the page seeds `Dist2Extra.xBox`.
//  - A plain sheet whose first numeric column became X (a groups sheet that starts with `Ctrl`): the stage says the column is not
//    drawn and the user can choose to plot it (`xColumnOffer`, `statXColumnNote.ts`), which writes the same `xBox` (one undo entry).
//
// `xBox` holds the dataset, the X column's place among the plotted columns and the two plotted columns it stood between, all by short
// name. The stage draws it there as channel -1 (every grouping reader already takes -1 for the X column), and only while all of that
// still holds: another dataset in the window, or other picked Y columns, do not get the box. The user takes it out with `xBoxHidden`
// (`StatPageMarksControls`, one undo entry).
//
// Fail closed: only a per-channel box / violin / strip plot, never twice, never past the list.

import type { Dist2Extra } from "../../lib/statDist2Extra";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { channelsOf } from "../../lib/statPageMarks";

/** The channel a saved short name stands at now: an Origin sheet's own short names, else the plain sheet's column labels (NaN: gone or ambiguous). */
export function channelOfName(metadata: Record<string, unknown> | undefined, labels: readonly string[] | undefined, name: string): number {
  if (Array.isArray(metadata?.origin_column_names) || !labels) return channelsOf(metadata, [name])[0];
  if (name === String(metadata?.x_column_name ?? "")) return -1;
  const at = labels.indexOf(name);
  return at >= 0 && labels.lastIndexOf(name) === at ? at : NaN;
}

const XMODES: ReadonlySet<string> = new Set(["box", "violin", "strip", "ridgeline", "sideviolin", "lollipop"]);

/** `plotted` with the X column (-1) inserted where the page had it, or `plotted` itself. */
export function withXBox(plotted: readonly number[], mode: string | undefined, extra: Dist2Extra | undefined, dsId: string | undefined, metadata?: Record<string, unknown>, labels?: readonly string[]): readonly number[] {
  const e = extra ? cleanDist2Extra(extra) : undefined;
  const x = e?.xBox;
  if (!x || e?.xBoxHidden || x.ds !== dsId || !XMODES.has(mode ?? "")) return plotted;
  if (x.at > plotted.length || plotted.includes(-1)) return plotted;
  if (String(metadata?.x_column_name ?? "") !== x.x) return plotted; // another column is X now
  const around = (name: string | null) => (name === null ? null : channelOfName(metadata, labels, name));
  if ((plotted[x.at - 1] ?? null) !== around(x.left) || (plotted[x.at] ?? null) !== around(x.right)) return plotted; // other columns around it
  return [...plotted.slice(0, x.at), -1, ...plotted.slice(x.at)];
}
