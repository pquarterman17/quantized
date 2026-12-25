// The unit of a Q (momentum transfer) column, read from the file's own words. In lib/ so the Small-angle
// scattering window and Curve Fit (with its saved-fit replays) read it the same way.

import { inverseLength } from "./inverseLength";

export type QUnit = "1/A" | "1/nm";

/** Q unit from the column's unit text, then its name; null when neither says (the caller then assumes 1/Å and says so). */
export function guessQUnit(unit: string, label: string): QUnit | null {
  const t = `${unit} ${label}`;
  if (/nm\s*(\^?\s*[-\u2212\u207b]\s*1|\u207b\u00b9)|1\s*\/\s*nm/i.test(t)) return "1/nm";
  if (/[\u00c5\u212b]|\bA\s*(\^?\s*[-\u2212\u207b]\s*1|\u207b\u00b9)|1\s*\/\s*(A|\u00c5|ang)/i.test(t)) return "1/A";
  const per = inverseLength(unit);
  return per === "nm" ? "1/nm" : per ? "1/A" : null;
}
