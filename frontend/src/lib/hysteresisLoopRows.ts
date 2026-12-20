// Several loops in one worksheet (one M(H) file holding the 2 K, 4 K and 6 K loops): which columns tell the
// loops apart, what to call each loop, and the rows of the Hc / Mr / Ms table. The splitting itself is the
// backend's (`calc/magnetometry_loops.py`); this file only names things. Pure: no store, no React.

import type { HysteresisLoopEntry } from "./api/magnetometry";
import { detectMagXKind } from "./magDataKind";
import type { DataStruct } from "./types";

/** A column that could be held per loop, with the unit its label should carry. */
export interface HeldCandidate { name: string; unit: string; values: number[] }

/** Most columns sent: a held condition is a handful of temperature readings, not the worksheet. */
const MAX_HELD = 8;

/** The declared-temperature channels of `data`, on the kept rows `keep` (row indices into `data`), minus the
 *  plotted field and moment. A name is the column's label (the backend reports levels under it). */
export function heldTemperatureColumns(
  data: DataStruct, keep: readonly number[], skip: readonly (number | null)[],
): HeldCandidate[] {
  const out: HeldCandidate[] = [];
  data.labels.forEach((label, col) => {
    if (out.length >= MAX_HELD || skip.includes(col)) return;
    const unit = (data.units[col] ?? "").trim();
    if (unit === "" || detectMagXKind(label, unit).kind !== "temperature") return;
    const values = keep.map((row) => data.values[row]?.[col] ?? Number.NaN);
    if (values.every(Number.isFinite)) out.push({ name: label, unit, values });
  });
  return out;
}

/** "Temperature = 2.00 K" for a held loop, "Loop 2" for one cut by repeated sweeps, "Loop" for the only one. */
export function loopLabel(loop: HysteresisLoopEntry, units: Readonly<Record<string, string>>): string {
  const names = Object.keys(loop.held);
  if (names.length > 0) {
    const first = names[0]!;
    const unit = units[first] ? ` ${units[first]}` : "";
    return `${first} = ${loop.held[first]!.toFixed(2)}${unit}${loop.cycle > 0 ? `, cycle ${loop.cycle}` : ""}`;
  }
  return loop.cycle > 0 ? `Loop ${loop.cycle}` : `Loop ${loop.index + 1}`;
}

/** The cells of one loop's table row after its label: Hc, Mr, Ms, squareness, loop area, then its notes. */
export function loopCells(loop: HysteresisLoopEntry): (number | string | null)[] {
  const s = loop.summary;
  if (!s) return [null, null, null, null, null, loop.error ?? ""];
  const notes = [...(s.tailsOpen ? ["still open at the field ends"] : []), ...(s.backgroundSlope != null ? ["linear background not removed"] : [])];
  return [s.HcMean, s.MrMean, s.MsMean, s.squareness, s.loopArea, notes.join("; ")];
}
