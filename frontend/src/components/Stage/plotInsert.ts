// The plot menu's Insert rows that need the drawn plot: the title (typed in
// place) and a shaded band around the clicked x.

import type uPlot from "uplot";

import { editPlotTitle } from "../../store/inPlaceTitles";
import type { AppState } from "../../store/useApp";

/** Type the graph title in place: on the drawn title, or on the "Add title" placeholder of a graph without one. */
export function insertTitle(stage: Element): void {
  const add = stage.querySelector<HTMLElement>(".qzk-add-title");
  if (add) return add.click();
  const title = stage.querySelector<HTMLElement>(".u-title");
  if (title) editPlotTitle(title);
}

/** A full-height shade a tenth of the plot wide on screen, centred on `x` (the fill and edges are then edited as any
 *  shade). Measured in pixels, so a log or reciprocal axis keeps it around the click. */
export function insertShade(u: uPlot, x: number, add: AppState["addRegionShade"]): void {
  const box = u.over.getBoundingClientRect();
  const half = (u.scales.x.ori === 1 ? box.height : box.width) / 20;
  const at = u.valToPos(x, "x");
  const [x1, x2] = [u.posToVal(at - half, "x"), u.posToVal(at + half, "x")].sort((a, b) => a - b);
  add({ x1, x2, y1: 0, y2: 1, fill: "#3388cc", fullHeight: true });
}
