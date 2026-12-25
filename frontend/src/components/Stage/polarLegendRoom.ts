// The polar plot's legend and its circle make room for each other. Lazy, with the polar stage.
//
// The legend is a DOM box beside the canvas (`PlotLegend`), placed by the stage's frame variables (`--qz-frame-*`, what the X-Y plot's
// uPlot publishes): here the frame is the SQUARE the circle fills, which is what the export's polar axes box is, so a corner, a frame
// fraction and "outside right" mean the same place in both pictures. An "auto" legend is the `.out` column right of the frame; the
// circle gives it the room it measures.

import { ladder, SHARE } from "../../lib/legendAboveRoom";
import { drawnTexts, flag, frameOf, nameOf, put, say, saidOn, settleChosen, settledFor, settlePlaced, statedColumns, toBox, unsettled } from "../../lib/legendSettle";
import { discBoxes } from "../../lib/legendSpot";
import { observeResize } from "../../lib/ownDocument";
import { noteWords, type Word } from "../../lib/plotWords";
import { FRAME_VARS } from "../../lib/uplotFrameVars";

/** The `.qzk-stage` (or background stage) the canvas host sits in. */
const stageOf = (host: HTMLElement): HTMLElement | null => host.parentElement;

/** Pixels the circle gives up on the right for an `.out` legend: its width and the gap, never more than 40 % of the canvas. */
export function legendRoom(host: HTMLElement, width: number): number {
  const out = stageOf(host)?.querySelector<HTMLElement>(":scope > .qzk-legend.out");
  return out && out.offsetWidth > 0 ? Math.min(out.offsetWidth + 16, width * 0.4) : 0; // not laid out (0 wide): no room
}

const ABOVE = ':scope > .qzk-legend[style*="--lg-a"]';
const GAP = 4;
/** The share of its size a circle keeps with a legend above it (the export's floor, `figure_legend_seat._FLOOR`). */
const FLOOR = 0.6;

/** Decide where an above-frame legend stands, before the circle is laid out: above, in as many columns and as small (to 70 %) as keeps
 *  it on the canvas, within 30 % of its height and the circle (`circle(room)`) over 60 % of its size; else inside (`data-lg-in`,
 *  settled once the labels are drawn: `settlePolar`). */
export function seatPolarAbove(host: HTMLElement, circle: (room: number) => { cx: number; radius: number }): void {
  const stage = stageOf(host);
  const box = stage?.querySelector<HTMLElement>(ABOVE);
  if (!stage || !box) return void (stage && flag(stage, "data-lg-in", false));
  const key = JSON.stringify([nameOf(box), host.clientWidth, host.clientHeight, circle(0)]);
  const last = decided.get(stage); // it counts only while what it said is still there: hiding the legend takes it back
  if (last?.key === key && (last.said === null ? stage.hasAttribute("data-lg-in") : last.said === saidOn(stage))) return;
  const stated = statedColumns(box), least = FLOOR * circle(0).radius, align = Number(box.style.getPropertyValue("--lg-a"));
  flag(stage, "data-lg-in", false);
  const above = ladder(stated, (n, scale) => say(stage, n < stated ? n : null, scale), () => {
    const high = box.offsetHeight + GAP, wide = box.offsetWidth, { cx, radius } = circle(high);
    const left = cx - radius + align * (2 * radius - wide);
    return high <= SHARE * host.clientHeight && left >= 0 && left + wide <= host.clientWidth && radius >= least;
  });
  flag(stage, "data-lg-in", !above);
  decided.set(stage, { key, said: above ? saidOn(stage) : null });
}
const decided = new WeakMap<HTMLElement, { key: string; said: string | null }>(); // what was decided for, and said of a legend above

/** After the drawing: a legend that keeps a place, or found none above, stands off the labels just drawn. `words`: what was
 *  drawn, which every reader of drawn texts gets (`lib/legendSettle.drawnTexts`). */
export function settlePolar(host: HTMLElement, canvas?: HTMLCanvasElement, words: Word[] = []): void {
  if (canvas) noteWords(canvas, words);
  const stage = stageOf(host);
  if (!stage) return;
  const box = stage.querySelector<HTMLElement>(ABOVE);
  if (!box) { decided.delete(stage); return settlePlaced(stage, true); }
  if (!stage.hasAttribute("data-lg-in")) return;
  const s = toBox(stage.getBoundingClientRect()), f = frameOf(stage), texts = drawnTexts(stage);
  const key = JSON.stringify([nameOf(box), ...[s, f, ...texts].map((b) => b.map(Math.round))]);
  if (!unsettled(stage, box, key)) return;
  settleChosen(box, stage, (tools) => ({ region: s, texts: [...texts, ...tools], plots: discBoxes(f[0], f[1], f[2] - f[0]), aside: true }));
  settledFor(stage, box, key);
}

/** Pixels the circle gives up at its top for a legend above its frame (an imported place): its height (at most 30 % of
 *  the canvas, `seatPolarAbove`). 0 when there is none, it stands inside, or it is not laid out. */
export function aboveRoom(host: HTMLElement): number {
  const stage = stageOf(host);
  const above = stage?.hasAttribute("data-lg-in") ? null : stage?.querySelector<HTMLElement>(ABOVE);
  return above && above.offsetHeight > 0 ? above.offsetHeight + GAP : 0;
}

/** Publish the circle's frame (relative to the stage) for the legend's `calc()` placement. */
export function publishFrame(host: HTMLElement, cx: number, cy: number, radius: number, lift = 0): void {
  const stage = stageOf(host);
  if (!stage) return;
  const set = (name: string, px: number) => put(stage, name, `${Math.round(px * 100) / 100}px`);
  set(FRAME_VARS.left, host.offsetLeft + cx - radius);
  set(FRAME_VARS.top, host.offsetTop + cy - radius);
  set(FRAME_VARS.width, 2 * radius);
  set(FRAME_VARS.height, 2 * radius);
  set("--qz-lg-lift", lift); // a legend above the frame stands over the 90-degree label, not on it
}

/** Repaint when the room the legend takes changes: it appears, goes, is moved beside or off the circle, or changes size (a rename,
 *  a look, a font); `settle` a box that takes none (drawn without a repaint). Returns the cleanup. */
export function watchLegend(host: HTMLElement, width: () => number, repaint: () => void, settle: () => void = () => undefined): () => void {
  const stage = stageOf(host);
  if (!stage) return () => undefined;
  const above = () => stage.querySelector<HTMLElement>(ABOVE); // inside it takes no room, yet new names need a new fit
  const taken = () => `${legendRoom(host, width())} ${aboveRoom(host)} ${above()?.textContent ?? ""} ${above() ? statedColumns(above()!) : 0}`;
  let last = taken();
  const check = () => {
    const now = taken();
    if (now !== last) { last = now; repaint(); } else settle();
  };
  let ro: (() => void) | null = null;
  const attach = () => {
    ro?.();
    const box = stage.querySelector<HTMLElement>(":scope > .qzk-legend");
    ro = box ? observeResize(box, check) : null;
  };
  const mo = new MutationObserver(() => { attach(); check(); });
  mo.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
  attach();
  return () => { mo.disconnect(); ro?.(); };
}
