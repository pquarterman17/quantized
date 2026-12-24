// A single plot's legend ABOVE its frame (an imported `legend_above`, shell.css `[style*="--lg-a"]`): it stands over what the frame has
// above it (a factor, a top axis) and under the plot title, and the plot gives up its height. With no room it takes fewer columns,
// then smaller text (to 70 %), and then stands inside the frame (`data-lg-in`). Everything is said in stage variables that only the
// above-frame rules read: a legend the user moves (its style loses `--lg-a`) keeps nothing of this. Loaded with `legendAutoPlace`.

import type uPlot from "uplot";

import { fitInside, ladder, SHARE, stageSet } from "./legendAboveRoom";
import { observeResize } from "./ownDocument";

/** The share of the height the frame has with the legend inside that the legend may take (the export keeps 60 % of it,
 *  `figure_legend_seat._FLOOR`). */
const OF_FRAME = 0.4;
const ABOVE = ':scope > .qzk-legend[style*="--lg-a"]';
const plots = new WeakMap<HTMLElement, uPlot>(); // by stage: the plot drawn last
const watched = new WeakSet<HTMLElement>(); // stages and boxes already observed

function seat(box: HTMLElement, stage: HTMLElement, u: uPlot): void {
  // gone (the legend is drawn anew once its look's chunk is here), or moved since: the corner it has now is the user's
  if (!box.isConnected || !box.style.getPropertyValue("--lg-a")) return;
  const grid = box.querySelector<HTMLElement>(".qzk-legend-grid");
  const stated = Number(grid?.style.getPropertyValue("--lg-n")) || 1;
  const set = stageSet(stage, stated);
  // the frame's height with the legend inside: the stage under its tools, less the plot's own titles and numbers
  const inner = (height: number) => {
    const root = u.root?.getBoundingClientRect().height;
    const clear = parseFloat(getComputedStyle(stage).getPropertyValue("--qz-dock-clear")) || 8;
    return root ? height - clear - (root - u.over.getBoundingClientRect().height) : Infinity;
  };
  const fits = () => {
    const s = stage.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    return b.left >= s.left - 1 && b.right <= s.right + 1 && b.height <= Math.min(SHARE * s.height, OF_FRAME * inner(s.height));
  };
  stage.removeAttribute("data-lg-in");
  stage.removeAttribute("data-lg-wrap");
  stage.style.setProperty("--qz-lg-lift", `${u.over.offsetTop}px`);
  if (!ladder(stated, set, fits)) {
    stage.setAttribute("data-lg-in", "");
    fitInside(box, u.over.getBoundingClientRect(), stated, set, (on) => stage.toggleAttribute("data-lg-wrap", on));
  }
  stage.style.setProperty("--qz-out-h", `${box.offsetHeight}px`);
}

/** Seat `stage`'s above-frame legend for the plot as drawn, and again whenever the box changes size (the Legend popup) or the legend
 *  is drawn anew without a redraw of the plot. */
export function seatAbove(u: uPlot, stage: HTMLElement): void {
  plots.set(stage, u);
  if (!watched.has(stage)) {
    watched.add(stage);
    new MutationObserver(() => seatNow(stage)).observe(stage, { childList: true });
  }
  seatNow(stage);
}

function seatNow(stage: HTMLElement): void {
  const box = stage.querySelector<HTMLElement>(ABOVE);
  if (!box) return;
  if (!watched.has(box)) {
    watched.add(box);
    const again = () => seat(box, stage, plots.get(stage)!);
    observeResize([box], again);
    // the stated columns, text size, names or title may change with the box's size held by a fitted count (`seat` writes none of them)
    new MutationObserver(again).observe(box, { attributes: true, attributeFilter: ["style"], childList: true, characterData: true, subtree: true });
  }
  seat(box, stage, plots.get(stage)!);
}
