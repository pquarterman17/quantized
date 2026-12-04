// The curves beside the boxes of a box draw (plan item 53, S20): each group's curve, computed once per group and kind (`lib/boxConnect.
// cachedProfile`, keyed on the draw's own group object), and the value range they reach. A kernel tail or a normal curve leaves the data, so
// the value axis grows to hold it, as it does for a notch: `statDrawMarks.comparisonExtent` adds `curveExtents`, which the screen, the
// export's domain, the hit test and the page marks all read.

import { cachedProfile, type CurveKind, type Profile } from "../../lib/boxConnect";
import { lookOf } from "../../lib/boxLook";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import type { StatDrawData } from "./statRender";

/** The curve of box `i` of `d` (null: no values, or no spread). */
export function curveProfileOf(d: Extract<StatDrawData, { mode: "box" }>, i: number, kind: CurveKind): Profile {
  const g = d.points?.[i];
  return g ? cachedProfile(g, () => g.points.map((p) => p.value), kind) : null;
}

/** The ends of every curve of a box draw; none for another mode or a plot without a curve look. */
export function curveExtents(d: StatDrawData, m: ResolvedStatMarks): number[] {
  if (d.mode !== "box" || !m.boxLooks) return [];
  return d.boxes.flatMap((b, i) => {
    const kind = lookOf(m.boxLooks, b.label)?.curve?.kind;
    const p = kind ? curveProfileOf(d, i, kind) : null;
    return p ? [p.x[0], p.x[p.x.length - 1]] : [];
  });
}
