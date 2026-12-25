// A free legend position on the export wire (`overrides.legend` / `polar.legend`): the ONE conversion, used by every export builder.
// A hand placement goes out as `loc: "axes"` with `pin` (calc/figure_legend_hand.py). An older two-number position is a fraction of the STAGE,
// which only the screen knows: it is measured from the box that shows it now. Lazy: export builders only.
//
// `loc: "custom"` is NOT used here any more: it means the box's centre as a fraction of the figure, y up (the Figure Builder's drag).

import { focusedDoc, trackedDocs } from "./focusedDoc";
import { handPlace, type LegendXY } from "./legendHand";

export interface FreeLegendWire { loc: "axes"; anchor: [number, number]; pin: [number, number] }

/** The placement of the boxes on screen drawn from these numbers (`--lg-k`; the export gets a copy of the view, so the
 *  array is no name), or null when there is none, or several that disagree. */
function onScreen(xy: LegendXY): LegendXY | null {
  const key = String(xy);
  const places = [focusedDoc(), ...trackedDocs()].flatMap((d) => [...d.querySelectorAll<HTMLElement>(".qzk-legend")]).flatMap((b) => {
    const r = b.getBoundingClientRect();
    return b.style.getPropertyValue("--lg-k") === key && b.parentElement && r.width && r.height ? [handPlace(r.left, r.top, r.width, r.height, b.parentElement)] : [];
  });
  const same = (p: LegendXY) => p.every((v, i) => Math.abs(v - places[0][i]!) < 0.005);
  return places.length && places.every(same) ? places[0] : null;
}

/** The wire for `xy`. An older position with no box on screen to measure is sent as the same fraction of the frame, from its
 *  top left: close to the screen's place, not exact. The saved value is never rewritten here. */
export function freeLegendWire(xy: LegendXY): FreeLegendWire {
  const [x, y, px = 0, py = 0] = xy.length === 4 ? xy : (onScreen(xy) ?? xy);
  return { loc: "axes", anchor: [x, y], pin: [px, py] };
}

/** The wire of an imported frame place `legendFrameXY`: THE one conversion too. Inside the frame it is the anchor. Above it (`[align, -1]`)
 *  it goes out under a place every older release knows and draws whole, the `[align, -1]` beside it, which only this one reads
 *  (calc/figure_legend_above.is_above): a report keeps the request it was sent with, and may be opened by any of them. */
export function frameLegendWire(xy: [number, number], polar = false): { loc: "axes" | "outside top" | "auto"; anchor: [number, number] } {
  return { loc: xy[1] > -1 ? "axes" : polar ? "auto" : "outside top", anchor: xy };
}
