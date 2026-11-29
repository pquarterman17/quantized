// The suffix map gridding appends to a map's name: "<sheet> · grid Linear", "<sheet> ·
// variance Kriging logXY". It is made by `gridLabel` (mapGridForm.ts) and nowhere else, so
// the set of every suffix the app can write is enumerated FROM `gridLabel`, never matched
// by a loose pattern: a name that merely looks similar keeps its tail.

import { emptyGridForm, gridLabel, METHOD_OPTIONS } from "./mapGridForm";

const SEP = " · ";
let suffixes: string[] | null = null;

function allSuffixes(): string[] {
  if (suffixes) return suffixes;
  const out: string[] = [];
  for (const o of METHOD_OPTIONS) {
    for (const output of ["value", "variance"] as const) {
      for (const logX of [false, true]) {
        for (const logY of [false, true]) {
          out.push(SEP + gridLabel({ ...emptyGridForm(), method: o.value, output, logX, logY }));
        }
      }
    }
  }
  // longest first, so " · grid Linear logXY" is never cut as " · grid Linear"
  suffixes = out.sort((a, b) => b.length - a.length);
  return suffixes;
}

/** The name of the sheet a gridded map came from: the one trailing gridding suffix removed
 *  (case-insensitively, as the stack picker lowercases names); any other name is returned as is. */
export function stripGridSuffix(name: string): string {
  const low = name.toLowerCase();
  const hit = allSuffixes().find((s) => low.endsWith(s.toLowerCase()));
  return hit ? name.slice(0, name.length - hit.length) : name;
}
