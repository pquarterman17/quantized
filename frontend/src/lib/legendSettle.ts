// The settle of a legend box that keeps a place on screen: one put there by hand, an imported one in or above its frame, a corner. The
// export's rule (calc/figure_legend_placed.py; the numbers are lib/legendFit and lib/legendSpot): whole on the stage, a box that stood
// whole inside the frame still inside it, off every number, title and angle label; too tall or too wide, in other columns, then with
// smaller text, and only then over the plot's marks. The stored place never changes. What was found is SAID on the element that holds
// the box (`--qz-lg-*`, `data-lg-fit`; shell.css reads it), never on the box, and only when something has to change. Lazy.

import { fitBox, type Fit, type Room } from "./legendFit";
import { discBoxes, freeSpot, type Box } from "./legendSpot";
import { ownerDoc } from "./ownDocument";
import { numberBoxes } from "./pageLabelNumbersEdit";
import { titleBoxes } from "./pageTitleBoxes";
import { wordsUnder } from "./plotWords";

/** Between the box and a text or frame it stands beside, px (the export's 2 pt). */
export const GAP = 3;
const LEAST_PX = 20 / 3; // the smallest text: 5 pt, the export's
const EDGE = 0.005; // frame fractions: rounding
const ORIGIN = { left: 0, top: 0 };

export const toBox = (r: { left: number; top: number; width: number; height: number }): Box => [r.left, r.top, r.left + r.width, r.top + r.height];

/** Write a custom property (null: remove it) or a flag only when it changes: a write no reader needs is a style pass for nothing. */
export function put(el: HTMLElement, name: string, value: string | null): void {
  if ((el.style.getPropertyValue(name) || null) === value) return;
  if (value === null) el.style.removeProperty(name);
  else el.style.setProperty(name, value);
}
export const flag = (el: HTMLElement, name: string, on: boolean): void => { if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on); };

/** The box of a text element's own letters: a title's element is as wide as the plot. */
function inkBox(el: HTMLElement): Box {
  const range = ownerDoc(el).createRange();
  range.selectNodeContents(el);
  return toBox(range.getBoundingClientRect?.() ?? el.getBoundingClientRect());
}

/** Every text drawn under `root` that a legend must not cover, client px: numbers, factors, axis titles, plot titles and page letters
 *  (a polar plot: its angle labels, radius numbers, caption and title). */
export function drawnTexts(root: ParentNode): Box[] {
  const out = [...numberBoxes(root, ORIGIN), ...titleBoxes(root, ORIGIN), ...wordsUnder(root)].map(toBox);
  root.querySelectorAll<HTMLElement>(".u-title, [data-page-label]").forEach((el) => { if (el.textContent?.trim()) out.push(inkBox(el)); });
  return out.filter((b) => b[2] > b[0] && b[3] > b[1]);
}

/** The floating tools over the stage: the app puts no legend of its own choosing under them. */
const toolBoxes = (stage: HTMLElement): Box[] => [...stage.querySelectorAll<HTMLElement>(":scope > .qzk-float-tools")].map((el) => toBox(el.getBoundingClientRect()));

/** The plot frame of a stage in client px (a polar plot: the circle's square), as the plot publishes it; the stage where none is. */
export function frameOf(stage: HTMLElement): Box {
  const r = stage.getBoundingClientRect();
  const px = (name: string, or: number) => parseFloat(stage.style.getPropertyValue(`--qz-frame-${name}`)) || or;
  const left = r.left + px("left", 0), top = r.top + px("top", 0);
  return [left, top, left + px("width", r.width), top + px("height", r.height)];
}

export const statedColumns = (box: HTMLElement): number =>
  Number(box.querySelector<HTMLElement>(".qzk-legend-grid")?.style.getPropertyValue("--lg-n")) || box.querySelectorAll(".qzk-legend-col").length || 1;
const rowsOf = (box: HTMLElement): HTMLElement[] => [...box.querySelectorAll<HTMLElement>(".it:not(.qzk-legend-title)")];

/** Say on `holder` how its legend is fitted: in how many columns (null: as stated), at which share of its text size, moved how far.
 *  `tight`: its rows are as small as their text (no hover buttons, a swatch in ems), as every fitted box's are. */
export function say(holder: HTMLElement, columns: number | null, scale = 1, dx = 0, dy = 0, tight = columns !== null || scale < 1): void {
  const px = (v: number) => (Math.abs(v) > 0.5 ? `${Math.round(v * 100) / 100}px` : null);
  put(holder, "--qz-lg-n", columns === null ? null : String(columns));
  put(holder, "--qz-lg-fit", scale < 1 ? String(scale) : null);
  put(holder, "--qz-lg-dx", px(dx));
  put(holder, "--qz-lg-dy", px(dy));
  flag(holder, "data-lg-n", columns !== null);
  flag(holder, "data-lg-tight", tight);
  flag(holder, "data-lg-fit", columns !== null || scale < 1 || !!px(dx) || !!px(dy));
}

/** Fit `box` in `room` and say how, its text no smaller than `floor` of its size. A box of a size the user set keeps it: it is only moved. */
export function settleBox(box: HTMLElement, room: Room, floor = 0): Fit {
  const holder = box.parentElement!;
  const fixed = box.style.width.endsWith("px");
  const rows = fixed ? 1 : rowsOf(box).length, stated = fixed ? 1 : statedColumns(box);
  say(holder, null);
  const px = parseFloat(getComputedStyle(rowsOf(box)[0] ?? box).fontSize) || LEAST_PX;
  const at = (tight: boolean) => (columns: number, scale: number) => {
    say(holder, columns === stated ? null : columns, scale, 0, 0, tight);
    const r = box.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height] as const;
  };
  const least = fixed ? 1 : Math.min(1, Math.max(floor, LEAST_PX / px)), whole = { gap: GAP, ...room };
  let tight = false; // as it is, if it fits so
  let fit = fitBox(() => at(false)(stated, 1), 1, 1, whole, 1);
  if (fit.covers && !fixed) [fit, tight] = [fitBox(at(true), rows, stated, whole, least), true];
  else fit = { ...fit, columns: stated };
  const [x, y] = at(tight)(fit.columns, fit.scale);
  say(holder, fit.columns === stated ? null : fit.columns, fit.scale, fit.x - x, fit.y - y, tight);
  return fit;
}

/** `settleBox` for a place the app chose: off the floating tools as well, where a spot clear of every text allows it. */
export function settleChosen(box: HTMLElement, stage: HTMLElement, room: (tools: readonly Box[]) => Room): void {
  if (settleBox(box, room(toolBoxes(stage))).covers === 2) settleBox(box, room([]));
}

/** The rooms a hand placement `place` (lib/legendHand) is tried in, and the least text size in each: the frame for a box that stood whole
 *  inside it. The margin it stood in for one beside the frame (`sides` of the export, whose layout makes that margin as wide as the box:
 *  the screen has only what is there, so text under 70 % is no gain); then, as for any other, the stage, off every text. */
export function placeRooms(place: readonly number[], frame: Box, stage: Box, texts: readonly Box[], polar = false): [Room, number][] {
  const [x = 0, y = 0, px = 0, py = 0] = place;
  if (polar) return [[{ region: stage, texts, plots: discBoxes(frame[0], frame[1], frame[2] - frame[0]) }, 0]];
  const [l, t, r, b] = stage;
  const margin: Box | null = y <= EDGE && py === 1 ? [l, t, r, frame[1]] : y >= 1 - EDGE && py === 0 ? [l, frame[3], r, b]
    : x <= EDGE && px === 1 ? [l, t, frame[0], b] : x >= 1 - EDGE && px === 0 ? [frame[2], t, r, b] : null;
  if (margin) return [[{ region: margin, texts }, 0.7], [{ region: stage, texts }, 0]];
  if ([x, y].every((v) => v >= -EDGE && v <= 1 + EDGE)) return [[{ region: frame, texts: [], beyond: { region: stage, texts } }, 0]];
  return [[{ region: stage, texts }, 0]];
}

/** Where a box of this size let go with its top left at client `(left, top)` stands: whole on the stage, on no text, and beside the plot
 *  area when it was let go beside it. */
export function dropSpot(stage: HTMLElement, left: number, top: number, width: number, height: number): { left: number; top: number } {
  const s = toBox(stage.getBoundingClientRect()), f = frameOf(stage);
  const plots = stage.querySelector(".u-over") ? [f] : discBoxes(f[0], f[1], f[2] - f[0]);
  const at = [Math.max(s[0], Math.min(left, s[2] - width)), Math.max(s[1], Math.min(top, s[3] - height))] as const;
  const [x, y] = freeSpot(at, [width, height], s, drawnTexts(stage), plots, GAP);
  return { left: x, top: y };
}

const settled = new WeakMap<HTMLElement, { key: string; size: string }>(); // by holder: what its legend was last settled for
const sizeOf = (box: HTMLElement): string => { const r = box.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };

/** Whether `box` has to be settled again for `key`: that, or the box's own size, is not what the last settle left (`settledFor`). */
export function unsettled(holder: HTMLElement, box: HTMLElement, key: string): boolean {
  const last = settled.get(holder);
  return !last || last.key !== key || last.size !== sizeOf(box);
}
export const settledFor = (holder: HTMLElement, box: HTMLElement, key: string): void => void settled.set(holder, { key, size: sizeOf(box) });

/** What the box itself is: its style, look and texts. */
export const nameOf = (box: HTMLElement): string => [box.className, box.getAttribute("style"), statedColumns(box), box.textContent].join("|");

/** Settle the stage's first legend where it stands by CSS: a hand placement by its rule, any other free or corner box whole on the
 *  stage. The automatic legend has its own rules (lib/legendAutoPlace), and nothing stays said for it. */
export function settlePlaced(stage: HTMLElement, polar = false): void {
  const box = stage.querySelector<HTMLElement>(":scope > .qzk-legend:not(.qzk-more-legend)");
  if (!box || box.classList.contains("auto") || box.classList.contains("out")) return say(stage, null);
  if (!box.getBoundingClientRect().width) return; // not laid out
  const place = box.style.getPropertyValue("--lg-k").split(",").map(Number);
  const hand = place.length === 4;
  const s = toBox(stage.getBoundingClientRect()), f = frameOf(stage), texts = hand ? drawnTexts(stage) : [];
  const key = JSON.stringify([nameOf(box), ...[s, f, ...texts].map((b) => b.map((v, k) => Math.round(v - s[k % 2]!)))]);
  if (!unsettled(stage, box, key)) return;
  const rooms: [Room, number][] = hand ? placeRooms(place, f, s, texts, polar) : [[{ region: s, texts }, 0]];
  rooms.some(([room, floor], i) => settleBox(box, room, floor).covers === 0 || i === rooms.length - 1);
  settledFor(stage, box, key);
}
