// A free legend position on the export wire (`overrides.legend` / `polar.legend`): the ONE conversion, used by every export builder.
// A hand placement goes out as `loc: "axes"` with the pinned point of the box and which point it is (`point`, `pin`:
// calc/figure_legend_hand.py). `anchor` is the box's top left corner, measured from the box on screen: a release that reads neither
// hangs the box by it, close to where it stood. An older two-number position is a fraction of the STAGE, which only the screen knows:
// it is measured from the box that shows it now. The box's `columns` and `size` on screen ride along (and, when its names wrap there or the user sized it, the
// `width` they wrap in), as shares of the frame's: the export starts from them (figure_legend_placed). An older release ignores them. Lazy:
// export builders only.
//
// `loc: "custom"` is NOT used here any more: it means the box's centre as a fraction of the figure, y up (the Figure Builder's drag).

import { focusedDoc, trackedDocs } from "./focusedDoc";
import { handPlace, type LegendXY } from "./legendHand";
import { frameOf, isSized } from "./legendSettle";

export interface FreeLegendWire { loc: "axes"; anchor: [number, number]; point?: [number, number]; pin: [number, number]; columns?: number; width?: number; size?: [number, number] }

interface Shown { place: [number, number, number, number]; corner: [number, number]; size: [number, number]; columns?: number; width?: number }

/** How `box`, `wide` px of a frame `of` px, lays its rows out: its columns, and its width's share of the frame when a name wraps or the user
 *  gave it a size (the
 *  name's own lines count: in columns the unseen reorder arrows make a row taller, and the box wider, which the export has none of). */
function layout(box: HTMLElement, wide: number, of: number): Pick<Shown, "columns" | "width"> {
  const rows = [...box.querySelectorAll<HTMLElement>(".it:not(.qzk-legend-title)")].filter((it) => it.getBoundingClientRect().width > 0);
  if (!rows.length) return {};
  const columns = new Set(rows.map((it) => Math.round(it.getBoundingClientRect().left))).size;
  const names = rows.flatMap((it) => it.querySelector<HTMLElement>(".qzk-legend-label") ?? []);
  if (!isSized(box) && !names.some((n) => n.offsetHeight > 1.7 * parseFloat(getComputedStyle(n).fontSize))) return { columns };
  const arrows = rows[0]!.querySelector<HTMLElement>(".qzk-legend-reorder"), css = arrows && getComputedStyle(arrows);
  const unseen = css && css.position !== "absolute" ? columns * (arrows.offsetWidth + (parseFloat(css.marginLeft) || 0)) : 0;
  return { columns, width: (wide - unseen) / of };
}

/** The boxes on screen drawn from these numbers (`--lg-k`; the export gets a copy of the view, so the array is no name): the hand
 *  placement and the top left corner they have, or null when there is none, or several that disagree. */
function onScreen(xy: LegendXY): Shown | null {
  const key = String(xy);
  const all = [focusedDoc(), ...trackedDocs()].flatMap((d) => [...d.querySelectorAll<HTMLElement>(".qzk-legend")]).flatMap((b): Shown[] => {
    const r = b.getBoundingClientRect(), stage = b.parentElement;
    if (b.style.getPropertyValue("--lg-k") !== key || !stage || !r.width || !r.height) return [];
    const f = frameOf(stage);
    const fw = f[2] - f[0], fh = f[3] - f[1];
    return [{ size: [r.width / fw, r.height / fh], place: handPlace(r.left, r.top, r.width, r.height, stage), corner: [(r.left - f[0]) / fw, (r.top - f[1]) / fh], ...layout(b, r.width, fw) }];
  });
  const same = (s: Shown) => s.columns === all[0]!.columns && s.place.every((v, i) => Math.abs(v - all[0]!.place[i]!) < 0.005);
  return all.length && all.every(same) ? all[0]! : null;
}

/** The wire for `xy`. With no box on screen to measure, a hand placement goes out without its corner, and an older position as the same
 *  fraction of the frame, from its top left: close to the screen's place, not exact. The saved value is never rewritten here. */
export function freeLegendWire(xy: LegendXY): FreeLegendWire {
  const shown = onScreen(xy);
  const [x, y, px = 0, py = 0] = xy.length > 2 ? xy : (shown?.place ?? xy);
  const corner = px || py ? shown?.corner : undefined; // pinned by its top left, the point is that corner
  const { columns, width, size } = shown ?? {};
  return { loc: "axes", anchor: corner ?? [x, y], ...(corner ? { point: [x, y] as [number, number] } : {}), pin: [px, py], ...(columns ? { columns } : {}), ...(width ? { width } : {}), ...(size ? { size } : {}) };
}

/** The wire of an imported frame place `legendFrameXY`: THE one conversion too. Inside the frame it is the anchor. Above it (`[align, -1]`)
 *  it goes out under a place every older release knows and draws whole, the `[align, -1]` beside it, which only this one reads
 *  (calc/figure_legend_above.is_above): a report keeps the request it was sent with, and may be opened by any of them. */
export function frameLegendWire(xy: [number, number], polar = false): { loc: "axes" | "outside top" | "auto"; anchor: [number, number] } {
  return { loc: xy[1] > -1 ? "axes" : polar ? "auto" : "outside top", anchor: xy };
}
