// A free legend position on the export wire (`overrides.legend` / `polar.legend`): the ONE conversion, used by every export builder.
// A hand placement goes out as `loc: "hand"` (calc/figure_legend_hand.py). An older two-number position is a fraction of the STAGE,
// which only the screen knows: it is measured from the box that shows it now. Lazy: export builders only.
//
// `loc: "custom"` is NOT used here any more: it means the box's centre as a fraction of the figure, y up (the Figure Builder's drag).

import { focusedDoc, trackedDocs } from "./focusedDoc";
import { handPlace, type LegendXY } from "./legendHand";

export interface FreeLegendWire { loc: "hand"; anchor: [number, number]; pin: [number, number] }

/** The placement of the legend box on screen that stands at the older position `xy` (the focused stage first), or null. */
function onScreen([x, y]: LegendXY): LegendXY | null {
  const at = (css: string, v: number) => css.endsWith("%") && Math.abs(parseFloat(css) - v * 100) < 0.01;
  const boxes = [focusedDoc(), ...trackedDocs()].flatMap((d) => [".qzk-stage", ".qzk-bg-stage"].flatMap((s) => [...d.querySelectorAll<HTMLElement>(`${s} > .qzk-legend`)]));
  const box = boxes.find((b) => at(b.style.left, x) && at(b.style.top, y));
  const r = box?.getBoundingClientRect();
  return box?.parentElement && r && r.width && r.height ? handPlace(r.left, r.top, r.width, r.height, box.parentElement) : null;
}

/** The wire for `xy`. An older position with no box on screen to measure is sent as the same fraction of the frame, from its
 *  top left: close to the screen's place, not exact. The saved value is never rewritten here. */
export function freeLegendWire(xy: LegendXY): FreeLegendWire {
  const [x, y, px = 0, py = 0] = xy.length === 4 ? xy : (onScreen(xy) ?? xy);
  return { loc: "hand", anchor: [x, y], pin: [px, py] };
}
