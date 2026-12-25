// A free legend position on the export wire (`overrides.legend` / `polar.legend`): the ONE conversion, used by every export builder.
// A hand placement goes out as `loc: "axes"` with the pinned point of the box and which point it is (`point`, `pin`:
// calc/figure_legend_hand.py). `anchor` is the box's top left corner, measured from the box on screen: a release that reads neither
// hangs the box by it, close to where it stood. An older two-number position is a fraction of the STAGE, which only the screen knows:
// it is measured from the box that shows it now. Lazy: export builders only.
//
// `loc: "custom"` is NOT used here any more: it means the box's centre as a fraction of the figure, y up (the Figure Builder's drag).

import { focusedDoc, trackedDocs } from "./focusedDoc";
import { handPlace, type LegendXY } from "./legendHand";
import { frameOf } from "./legendSettle";

export interface FreeLegendWire { loc: "axes"; anchor: [number, number]; point?: [number, number]; pin: [number, number] }

interface Shown { place: [number, number, number, number]; corner: [number, number] }

/** The boxes on screen drawn from these numbers (`--lg-k`; the export gets a copy of the view, so the array is no name): the hand
 *  placement and the top left corner they have, or null when there is none, or several that disagree. */
function onScreen(xy: LegendXY): Shown | null {
  const key = String(xy);
  const all = [focusedDoc(), ...trackedDocs()].flatMap((d) => [...d.querySelectorAll<HTMLElement>(".qzk-legend")]).flatMap((b): Shown[] => {
    const r = b.getBoundingClientRect(), stage = b.parentElement;
    if (b.style.getPropertyValue("--lg-k") !== key || !stage || !r.width || !r.height) return [];
    const f = frameOf(stage);
    return [{ place: handPlace(r.left, r.top, r.width, r.height, stage), corner: [(r.left - f[0]) / (f[2] - f[0]), (r.top - f[1]) / (f[3] - f[1])] }];
  });
  const same = (s: Shown) => s.place.every((v, i) => Math.abs(v - all[0]!.place[i]!) < 0.005);
  return all.length && all.every(same) ? all[0]! : null;
}

/** The wire for `xy`. With no box on screen to measure, a hand placement goes out without its corner, and an older position as the same
 *  fraction of the frame, from its top left: close to the screen's place, not exact. The saved value is never rewritten here. */
export function freeLegendWire(xy: LegendXY): FreeLegendWire {
  const shown = onScreen(xy);
  const [x, y, px = 0, py = 0] = xy.length > 2 ? xy : (shown?.place ?? xy);
  const corner = px || py ? shown?.corner : undefined; // pinned by its top left, the point is that corner
  return { loc: "axes", anchor: corner ?? [x, y], ...(corner ? { point: [x, y] as [number, number] } : {}), pin: [px, py] };
}

/** The wire of an imported frame place `legendFrameXY`: THE one conversion too. Inside the frame it is the anchor. Above it (`[align, -1]`)
 *  it goes out under a place every older release knows and draws whole, the `[align, -1]` beside it, which only this one reads
 *  (calc/figure_legend_above.is_above): a report keeps the request it was sent with, and may be opened by any of them. */
export function frameLegendWire(xy: [number, number], polar = false): { loc: "axes" | "outside top" | "auto"; anchor: [number, number] } {
  return { loc: xy[1] > -1 ? "axes" : polar ? "auto" : "outside top", anchor: xy };
}
