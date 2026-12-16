// "X column 'Ctrl' is not drawn": a plain sheet (a CSV, a text table) whose first numeric column became the X column. The per-channel
// box / violin / strip plots draw every plotted Y column and never X, so a groups sheet that starts with its `Ctrl` column silently lost
// that group. The stage says so and offers one click that plots it as the first group.
//
// The choice is explicit and the user's: it writes `Dist2Extra.xBox` (the same saved binding an Origin box page uses for its X column:
// dataset, the column's name, its place and the plotted column it stands before; an older release drops the key and draws the plot
// without it, as before) through `setDist2Extra`, so it is saved with the workspace and is ONE undo entry. `statXColumnBox.withXBox`
// reads it back, and the "X column box" checkbox (`StatPageMarksControls`) takes it out again.
//
// Fail closed: only a plain sheet (no Origin names), a per-channel plot of the modes that draw the X column (box, violin, strip, ridgeline, half / split violin, lollipop), an X column that holds
// numbers, and a first plotted column whose name is unique (the binding is by name). Anything else offers nothing.
import type { StatMode } from "../../lib/statstage";
import { cleanXBox, type XBox } from "../../lib/statPageMarks";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import type { Dataset } from "../../lib/types";
import { mixedUnitsMessage } from "./statMixedUnits";

export interface XColumnOffer {
  /** The X column's name, as the note quotes it. */
  name: string;
  /** What "Plot it as a group" writes. */
  box: XBox;
}

const MODES = new Set(["box", "violin", "strip", "ridgeline", "sideviolin", "lollipop"]);

export function xColumnOffer(
  ds: Dataset | null, mode: string, groupCol: number | null, plotted: readonly number[], extra: Dist2Extra,
): XColumnOffer | null {
  if (!ds || !MODES.has(mode) || groupCol != null || extra.xBox || plotted.includes(-1)) return null;
  const meta = ds.data.metadata ?? {};
  if (meta.origin_book !== undefined || Array.isArray(meta.origin_column_names)) return null; // an Origin page owns what it draws
  const name = typeof meta.x_column_name === "string" ? meta.x_column_name : "";
  const first = plotted[0] === undefined ? undefined : ds.data.labels[plotted[0]];
  if (name === "" || first === undefined || ds.data.labels.indexOf(first) !== ds.data.labels.lastIndexOf(first)) return null;
  if (!ds.data.time.some((t) => Number.isFinite(t))) return null;
  if (mixedUnitsMessage(mode as StatMode, null, [-1, ...plotted], [], ds.data) !== null) return null; // another unit than the plotted columns: one value axis would refuse it
  const box = cleanXBox({ ds: ds.id, x: name, at: 0, left: null, right: first });
  return box ? { name, box } : null;
}

/** The note's wording, one place for the stage and the tests. */
export const xColumnNote = (name: string): string => `X column '${name}' is not drawn`;
