// A single plot's legend ABOVE its frame (an imported `legend_above`, shell.css `[style*="--lg-a"]`): it stands over what the frame has
// above it (a factor, a top axis) and under the plot title, and the plot gives up its height. With no room it takes fewer columns,
// then smaller text (to 70 %), and then stands inside the frame (`data-lg-in`). Everything is said in stage variables that only the
// above-frame rules read: a legend the user moves (its style loses `--lg-a`) keeps nothing of this. Loaded with `legendAutoPlace`.

import type uPlot from "uplot";

import { observeResize } from "./ownDocument";

/** The stage's height the legend may take from the plot. */
const SHARE = 0.3;
const plots = new WeakMap<HTMLElement, uPlot>();

function seat(box: HTMLElement, stage: HTMLElement, u: uPlot): void {
  if (!box.style.getPropertyValue("--lg-a")) return; // moved since: the corner it has now is the user's
  const grid = box.querySelector<HTMLElement>(".qzk-legend-grid");
  const stated = Number(grid?.style.getPropertyValue("--lg-n")) || 1;
  const set = (columns: number, scale: number) => {
    if (columns < stated) stage.style.setProperty("--qz-lg-n", String(columns));
    else stage.style.removeProperty("--qz-lg-n");
    if (scale < 1) stage.style.setProperty("--qz-lg-fit", String(scale));
    else stage.style.removeProperty("--qz-lg-fit");
  };
  const fits = () => {
    const s = stage.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    return b.left >= s.left - 1 && b.right <= s.right + 1 && b.height <= SHARE * s.height;
  };
  stage.removeAttribute("data-lg-in");
  stage.style.setProperty("--qz-lg-lift", `${u.over.offsetTop}px`);
  let found = false;
  for (const scale of [1, 0.9, 0.8, 0.7]) {
    for (let n = stated; n > 0 && !found; n--) {
      set(n, scale);
      found = fits();
    }
    if (found) break;
  }
  if (!found) {
    set(stated, 1);
    stage.setAttribute("data-lg-in", "");
  }
  stage.style.setProperty("--qz-out-h", `${box.offsetHeight}px`);
}

/** Seat `stage`'s above-frame legend for the plot as drawn, and again whenever the box changes size (the Legend popup). */
export function seatAbove(u: uPlot, stage: HTMLElement): void {
  const box = stage.querySelector<HTMLElement>(':scope > .qzk-legend[style*="--lg-a"]');
  if (!box) return;
  const seen = plots.has(box);
  plots.set(box, u);
  if (!seen) observeResize([box], () => seat(box, stage, plots.get(box)!));
  seat(box, stage, u);
}
