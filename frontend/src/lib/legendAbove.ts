// The placed legend of a single plot (or a background window): settled after every draw of the plot, and whenever the box changes. A hand
// placement and any other free box: lib/legendSettle. One ABOVE its frame (an imported `legend_above`, shell.css `[style*="--lg-a"]`)
// stands over what the frame has above it (a factor, a top axis) and under the plot title, and the plot gives up its height
// (`--qz-lg-room`, read by the plot's host alone). With no room it takes fewer columns, then smaller text (to 70 %), and then stands
// inside the frame (`data-lg-in`). All of it is said on the stage, so a legend that is moved keeps nothing. Loaded with `legendAutoPlace`.

import type uPlot from "uplot";

import { ladder, SHARE } from "./legendAboveRoom";
import { drawnTexts, flag, nameOf, put, say, settleChosen, settledFor, settlePlaced, statedColumns, toBox, unsettled } from "./legendSettle";
import type { Box } from "./legendSpot";
import { observeResize } from "./ownDocument";

/** The share of the height the frame has with the legend inside that the legend and its gap may take: the plot keeps 60 %, and a
 *  little over it, as in the export (`figure_legend_seat._FLOOR`, `_SPARE`). */
export const OF_FRAME = 0.38;
const GAP = 4;
const FIRST = ":scope > .qzk-legend:not(.qzk-more-legend)";

interface Drawn { u: uPlot; notes: () => readonly { x0: number; y0: number; x1: number; y1: number }[] }
const plots = new WeakMap<HTMLElement, Drawn>(); // by stage: the plot drawn last, and what stands in its frame
const watched = new WeakSet<HTMLElement>(); // stages and boxes already observed

const release = (stage: HTMLElement): void => {
  put(stage, "--qz-lg-room", null);
  put(stage, "--qz-lg-lift", null);
  flag(stage, "data-lg-in", false);
};

function seat(box: HTMLElement, stage: HTMLElement, { u, notes }: Drawn): void {
  const root = u.root?.getBoundingClientRect().height, host = u.root?.parentElement, f = u.over.getBoundingClientRect();
  if (!root || !host || !f.height || !box.getBoundingClientRect().width) return; // a plot being built, or not laid out, says nothing of the stage
  const s = stage.getBoundingClientRect();
  // the frame's height with the legend inside: the host's own, with what this legend took of it, less the plot's titles and numbers
  const inner = Math.round(host.clientHeight + (parseFloat(stage.style.getPropertyValue("--qz-lg-room")) || 0) - (root - f.height));
  const frame = toBox(f), held = stage.hasAttribute("data-lg-in");
  const key = JSON.stringify([nameOf(box), Math.round(s.width), Math.round(s.height), inner]);
  // inside, it is fitted to the frame as it is now; above, the frame's size is its own doing
  const inside = key + JSON.stringify([frame.map(Math.round), notes()]);
  if (!unsettled(stage, box, held ? inside : key)) return put(stage, "--qz-lg-lift", held ? null : `${u.over.offsetTop}px`);
  const stated = statedColumns(box);
  flag(stage, "data-lg-in", false);
  put(stage, "--qz-lg-lift", `${u.over.offsetTop}px`);
  const above = ladder(stated, (n, scale) => say(stage, n < stated ? n : null, scale), () => {
    const b = box.getBoundingClientRect();
    return b.left >= s.left - 1 && b.right <= s.right + 1 && b.height + GAP <= Math.min(SHARE * s.height, OF_FRAME * inner);
  });
  put(stage, "--qz-lg-room", above ? `${Math.ceil(box.getBoundingClientRect().height) + GAP}px` : null);
  if (!above) {
    flag(stage, "data-lg-in", true);
    put(stage, "--qz-lg-lift", null);
    const texts = notes().map((b): Box => [f.left + b.x0, f.top + b.y0, f.left + b.x1, f.top + b.y1]);
    settleChosen(box, stage, (tools) => ({ region: frame, texts, beyond: { region: toBox(s), texts: [...drawnTexts(stage), ...tools, ...texts] } }));
  }
  settledFor(stage, box, above ? key : inside);
}

function settleNow(stage: HTMLElement): void {
  const drawn = plots.get(stage), box = stage.querySelector<HTMLElement>(FIRST);
  if (!drawn) return;
  if (box && !watched.has(box)) {
    watched.add(box);
    const again = () => { if (box.isConnected) settleNow(stage); };
    observeResize([box], again);
    // its place, look, names, columns or title may change with no redraw of the plot (nothing here writes on the box)
    new MutationObserver(again).observe(box, { attributes: true, attributeFilter: ["style", "class"], childList: true, characterData: true, subtree: true });
  }
  if (box?.style.getPropertyValue("--lg-a")) return seat(box, stage, drawn);
  release(stage);
  settlePlaced(stage);
}

/** Settle `stage`'s legend for the plot as drawn (`notes`: what a legend the app puts into the frame keeps off, frame px), and again
 *  whenever the box changes or the legend is drawn anew without a redraw of the plot. */
export function settleLegend(u: uPlot, stage: HTMLElement, notes: Drawn["notes"] = () => []): void {
  plots.set(stage, { u, notes });
  if (!watched.has(stage)) {
    watched.add(stage);
    new MutationObserver(() => settleNow(stage)).observe(stage, { childList: true });
  }
  settleNow(stage);
}
