// Reflectometry workspace: which fit, if any, the plots draw. The plots always show the values in the table, live: a fit is drawn
// only while it still IS the table (not out of date), or when the user picked it from "Saved fits", or when the saved fit that
// would show by default has exactly the table's values. Anything else is the preview. Pure.

import type { ReflFitRecord } from "../reflectivity/reflFitRecord";

const SAME = 1e-9;

/** Does this saved fit's result hold exactly the values the model sends now (same names, same numbers, same curves)? */
export function savedMatchesModel(saved: ReflFitRecord, request: { name: string; value: number }[], curveCount: number): boolean {
  if (saved.request.channels.length !== curveCount) return false;
  const now = new Map(request.map((p) => [p.name, p.value]));
  return saved.result.parameters.every((p) => {
    const v = now.get(p.name);
    if (v === undefined) return false;
    const scale = Math.max(Math.abs(v), Math.abs(p.value), 1e-300);
    return Math.abs(v - p.value) <= SAME * scale;
  });
}

export interface ShownFit {
  /** The saved fit to draw (picked, or matching the table), or null. */
  saved: ReflFitRecord | null;
  /** The live fit is the table's: draw it. */
  live: boolean;
}

export function shownFit(args: { showingLive: boolean; stale: boolean; picked: boolean; selected: ReflFitRecord | null; request: { name: string; value: number }[] | null; curveCount: number }): ShownFit {
  if (args.showingLive) return { live: !args.stale, saved: null };
  const s = args.selected;
  if (!s?.curves) return { live: false, saved: null };
  if (args.picked || (args.request !== null && savedMatchesModel(s, args.request, args.curveCount))) return { live: false, saved: s };
  return { live: false, saved: null };
}
