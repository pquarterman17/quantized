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

/** The numeric level of each loop (the temperature it was measured at, or the cycle number), so Hc, Mr and Ms plot
 *  against it directly. `null` when the loops carry no level. Named like the label: "Temperature (K)". */
export function loopLevel(
  loops: readonly HysteresisLoopEntry[], units: Readonly<Record<string, string>>,
): { name: string; unit: string; label: string; values: number[] } | null {
  const name = Object.keys(loops[0]?.held ?? {})[0];
  if (name !== undefined && loops.every((loop) => Number.isFinite(loop.held[name]))) {
    const unit = units[name] ?? "";
    return { name, unit, label: unit ? `${name} (${unit})` : name, values: loops.map((loop) => loop.held[name]!) };
  }
  if (loops.length > 1 && loops.every((loop) => loop.cycle > 0)) return { name: "Cycle", unit: "", label: "Cycle", values: loops.map((loop) => loop.cycle) };
  return null;
}

const SAID = /only known to|cannot be told|too (high|low)|one side only/;

/** The cells of one loop's table row after its label: Hc, loop shift, Mr, Ms, squareness, loop area, then its notes. */
export function loopCells(loop: HysteresisLoopEntry): (number | string | null)[] {
  const s = loop.summary;
  if (!s) return [null, null, null, null, null, null, loop.error ?? ""];
  const notes = [
    ...(s.tailsOpen ? ["still open at the field ends"] : []),
    ...(s.backgroundSlope != null ? ["linear background not removed"] : []),
    ...s.warnings.filter((w) => SAID.test(w)),
  ];
  return [s.HcMean, s.HShift ?? null, s.MrMean, s.MsMean, s.squareness, s.loopArea, notes.join("; ")];
}

/** The saved comparison table's result columns, in order. The same names for a worksheet batch, a By run and a loop
 *  table, so one set of trend figures reads them all (`hysteresisTrend.ts`). */
export const HYSTERESIS_COLUMNS = [
  "Hc", "Hc error", "Loop shift", "H unit", "Mr", "Ms", "Vertical shift", "M unit", "Squareness", "Loop area", "Area unit", "SFD peak H",
] as const;

export interface HysteresisMetrics {
  hc: number | null; hcErr?: number | null; shift: number | null; mr: number | null; ms: number | null; vshift: number | null;
  squareness: number | null; area: number | null; peakH: number | null;
}

/** One row of `HYSTERESIS_COLUMNS`. */
export function hysteresisColumnValues(m: HysteresisMetrics, hUnit: string, mUnit: string): (number | string | null)[] {
  return [
    m.hc, m.hcErr ?? null, m.shift, hUnit || null, m.mr, m.ms, m.vshift, mUnit || null, m.squareness, m.area,
    hUnit && mUnit ? `${hUnit}·${mUnit}` : null, m.peakH,
  ];
}

/** The metrics of a loop's summary (all null when the loop could not be analysed). */
export function summaryMetrics(loop: HysteresisLoopEntry): HysteresisMetrics {
  const s = loop.summary;
  return {
    hc: s?.HcMean ?? null, hcErr: s?.HcUncertainty ?? null, shift: s?.HShift ?? null, mr: s?.MrMean ?? null, ms: s?.MsMean ?? null, vshift: s?.MShift ?? null,
    squareness: s?.squareness ?? null, area: s?.loopArea ?? null, peakH: s?.SFD.peakH ?? null,
  };
}
