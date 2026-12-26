// The settle of a legend box that keeps a place on screen: one put there by hand, an imported one in or above its frame, a corner. The
// export's rule (calc/figure_legend_placed.py; the numbers are lib/legendFit and lib/legendSpot): whole on the stage, a box that stood
// whole inside the frame still inside it, off every number, title and angle label; too tall or too wide, in other columns, then with
// smaller text, and only then over the plot's marks. One put there by hand may cover the marks, that is the person's choice: it is laid
// out anew only when no spot near it is clear of the texts (`settleHand`). The stored place never changes. What was found is SAID on the element that holds
// the box (`--qz-lg-*`, `data-lg-fit`; shell.css reads it), never on the box, and only when something has to change. Lazy.

import { fitBox, fitNear, type Fit, type Room } from "./legendFit";
import { freeSpot, type Box } from "./legendSpot";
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

/** The box of a text element's own letters: a title's element is as wide as the plot, and one shortened to its room ends before its text. */
function inkBox(el: HTMLElement): Box {
  const range = ownerDoc(el).createRange();
  range.selectNodeContents(el);
  const own = toBox(el.getBoundingClientRect()), ink = range.getBoundingClientRect ? toBox(range.getBoundingClientRect()) : own;
  return [ink[0], ink[1], ink[2], el.style.overflow === "hidden" ? Math.min(ink[3], own[3]) : ink[3]];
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

/** Whether the user gave `box` a size of its own. */
export const isSized = (box: HTMLElement): boolean => box.style.width.endsWith("px");

/** Lay `box` out as asked and give where it stands; and what it is made of. A box of a size the user set has one layout. */
function layouts(box: HTMLElement) {
  const holder = box.parentElement!;
  const fixed = isSized(box);
  const rows = fixed ? 1 : rowsOf(box).length, stated = fixed ? 1 : statedColumns(box);
  const tell = (columns: number, scale: number, dx = 0, dy = 0, tight = columns !== stated || scale < 1) => say(holder, columns === stated ? null : columns, scale, dx, dy, tight);
  say(holder, null);
  flag(holder, "data-lg-over", false); // (with it off, the box is as large as its rows)
  if (fixed && (box.offsetWidth > holder.clientWidth || box.offsetHeight > holder.clientHeight)) flag(holder, "data-lg-over", true);
  const px = parseFloat(getComputedStyle(rowsOf(box)[0] ?? box).fontSize) || LEAST_PX;
  const at = (tight?: boolean) => (columns: number, scale: number) => {
    tell(columns, scale, 0, 0, tight);
    const r = box.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height] as const;
  };
  return { rows, stated, fixed, least: fixed ? 1 : Math.min(1, LEAST_PX / px), at, tell };
}

/** Fit `box` in `room` and say how. A box of a size the user set keeps it: it is only moved. */
export function settleBox(box: HTMLElement, room: Room): Fit {
  const { rows, stated, fixed, least, at, tell } = layouts(box), whole = { gap: GAP, ...room };
  let tight = false; // as it is, if it fits so
  let fit = fitBox(() => at(false)(stated, 1), 1, 1, whole, 1);
  if (fit.covers && !fixed) [fit, tight] = [fitBox(at(true), rows, stated, whole, least), true];
  else fit = { ...fit, columns: stated };
  const [x, y] = at(tight)(fit.columns, fit.scale);
  tell(fit.columns, fit.scale, fit.x - x, fit.y - y, tight);
  return fit;
}

/** Let `box` wrap at its width unless that cuts a name (a label shows two lines at most). */
function wrap(box: HTMLElement): void {
  const stage = box.parentElement!;
  flag(stage, "data-lg-wide", false);
  if ([...box.querySelectorAll<HTMLElement>(".qzk-legend-label")].some((l) => l.scrollHeight > l.clientHeight + 2)) flag(stage, "data-lg-wide", true);
}

const VARS = ["--qz-lg-n", "--qz-lg-fit", "--qz-lg-dx", "--qz-lg-dy", "--qz-lg-w"], FLAGS = ["data-lg-n", "data-lg-tight", "data-lg-fit", "data-lg-wide", "data-lg-over"];

/** Say nothing on `stage`, for a box about to be measured or given another size; the answer says it all again. */
export function hush(stage: HTMLElement): () => void {
  const was = [VARS.map((name) => stage.style.getPropertyValue(name)), FLAGS.map((name) => stage.hasAttribute(name))] as const;
  VARS.forEach((name) => put(stage, name, null));
  FLAGS.forEach((name) => flag(stage, name, false));
  return () => {
    VARS.forEach((name, i) => put(stage, name, was[0][i] || null));
    FLAGS.forEach((name, i) => flag(stage, name, was[1][i]!));
  };
}

/** The least size of a box the user sizes, every name whole: its longest word across and, `width` px wide, all the lines of its names
 *  (styles/shell.css: such a box is never smaller than its rows). A question: the box is left as it was. */
export function leastSize(box: HTMLElement, width = 0): { width: number; height: number } {
  const { width: w, height: h, transform } = box.style;
  Object.assign(box.style, { width: `${width}px`, height: "0px", transform: "none" });
  const r = box.getBoundingClientRect();
  Object.assign(box.style, { width: w, height: h, transform });
  return { width: Math.ceil(r.width), height: Math.ceil(r.height) };
}

/** Where a box held at `where(w, h)` (its top left at that size, client px) would stand if let go now, and its size: at the width of its
 *  rows, or wrapped where that keeps it nearer the pointer, at `wide` px or else at the least width that
 *  cuts no name. `leave`: `fitNear`'s.
 *  A question: the stage is left as it was. */
export function askHand(box: HTMLElement, where: (w: number, h: number) => readonly [number, number], wide?: number, leave?: readonly [number, number]): Asked & { wide?: number } {
  const stage = box.parentElement!, texts = drawnTexts(stage);
  const again = hush(stage);
  const way = ({ fit, width, height }: Asked) => { const [x, y] = where(width, height); return Math.hypot(fit.x - x, fit.y - y); };
  put(stage, "--qz-lg-w", "9999px");
  let found: Asked & { wide?: number } = settleHand(box, null, texts, where, leave);
  const full = found.width, right = stage.getBoundingClientRect().right;
  const widths = wide && way(found) > GAP ? [wide, Math.floor(right - where(wide, found.height)[0]), ...[0.55, 0.62, 0.7, 0.8].map((k) => Math.ceil(k * full))] : [];
  for (const w of widths.filter((v) => v >= wide! && v < full - 1).sort((a, b) => a - b)) {
    put(stage, "--qz-lg-w", `${w}px`);
    const narrow = settleHand(box, null, texts, where, leave);
    if (way(narrow) < way(found) - GAP) found = { ...narrow, wide: w };
    if (way(found) <= GAP) break;
  }
  again();
  return found;
}

export interface Asked { fit: Fit; width: number; height: number }

/** Fit a box the person put somewhere, whole on the stage and off its texts (lib/legendFit `fitNear`), and say how. `where(w, h)`: the top
 *  left the person gave a box of that size, client px; without it, where its style puts it. */
export function settleHand(box: HTMLElement, frame: Box | null, texts: readonly Box[], where?: (w: number, h: number) => readonly [number, number], leave?: readonly [number, number]): Asked {
  const stage = box.parentElement!, s = toBox(stage.getBoundingClientRect());
  const { rows, stated, least, at, tell } = layouts(box);
  wrap(box);
  const size = new Map<string, readonly [number, number]>();
  const stand = (columns: number, scale: number) => {
    const [x, y, w, h] = at()(columns, scale);
    size.set(`${columns} ${scale}`, [w, h]);
    return [...(where?.(w, h) ?? ([x, y] as const)), w, h] as const;
  };
  const own = stand(stated, 1), fits = frame && own[2] <= frame[2] - frame[0] + 0.5 && own[3] <= frame[3] - frame[1] + 0.5;
  const fit = (fits ? fitNear(stand, 1, 1, frame, [], GAP, 1) : null) ?? (leave ? fitNear(stand, rows, stated, s, texts, GAP, least, leave) : null) ?? fitNear(stand, rows, stated, s, texts, GAP, least) ?? fitBox(stand, rows, stated, { region: s, texts, gap: GAP }, least);
  const [w, h] = size.get(`${fit.columns} ${fit.scale}`)!;
  const [x, y] = at()(fit.columns, fit.scale);
  tell(fit.columns, fit.scale, fit.x - x, fit.y - y);
  return { fit, width: w, height: h };
}

/** `settleBox` for a place the app chose: off the floating tools as well, where a spot clear of every text allows it. */
export function settleChosen(box: HTMLElement, stage: HTMLElement, room: (tools: readonly Box[]) => Room): void {
  if (settleBox(box, room(toolBoxes(stage))).covers === 2) settleBox(box, room([]));
}

/** Whether a hand placement stood whole inside the frame (the export's `_within`): it stays inside while the frame holds it. */
function within([x = 0, y = 0, px = 0, py = 0]: readonly number[]): boolean {
  const beside = (x <= EDGE && px === 1) || (x >= 1 - EDGE && px === 0) || (y >= 1 - EDGE && py === 0) || (y <= EDGE && py === 1);
  return !beside && [x, y].every((v) => v >= -EDGE && v <= 1 + EDGE);
}

/** Where a box of this size let go with its top left at client `(left, top)` stands: whole on the stage, on the nearest spot clear of
 *  every text. */
export function dropSpot(stage: HTMLElement, left: number, top: number, width: number, height: number): { left: number; top: number } {
  const s = toBox(stage.getBoundingClientRect());
  const at = [Math.max(s[0], Math.min(left, s[2] - width)), Math.max(s[1], Math.min(top, s[3] - height))] as const;
  const [x, y] = freeSpot(at, [width, height], s, drawnTexts(stage), [], GAP);
  return { left: x, top: y };
}

const dropped = new WeakMap<HTMLElement, { place: string; columns: number; scale: number }>(); // by stage: how its legend was laid out when it was let go
/** Remember the layout a drop at `place` was worked out for, so the box is drawn as it was measured. */
export const droppedAs = (stage: HTMLElement, place: string, fit: Fit): void => void dropped.set(stage, { place, columns: fit.columns, scale: fit.scale });

const settled = new WeakMap<HTMLElement, { key: string; size: string; said: string }>(); // by holder: what its legend was last settled for
/** Everything a settle says on a holder. (`--qz-lg-lift` follows every draw of the plot, settled or not.) */
export const saidOn = (el: HTMLElement): string => [
  ...["--qz-lg-n", "--qz-lg-fit", "--qz-lg-dx", "--qz-lg-dy", "--qz-lg-room"].map((name) => el.style.getPropertyValue(name)),
  ...["data-lg-n", "data-lg-tight", "data-lg-fit", "data-lg-in", "data-lg-wide", "data-lg-over"].map((name) => el.hasAttribute(name)),
].join();
const sizeOf = (box: HTMLElement): string => { const r = box.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };

/** Whether `box` has to be settled again for `key`: that, the box's own size, or anything said on the holder is not what the last settle
 *  left (`settledFor`). What it said is taken back when the legend is hidden or moved: an answer counts only while it is still there. */
export function unsettled(holder: HTMLElement, box: HTMLElement, key: string): boolean {
  const last = settled.get(holder);
  return !last || last.key !== key || last.size !== sizeOf(box) || last.said !== saidOn(holder);
}
export const settledFor = (holder: HTMLElement, box: HTMLElement, key: string): void => void settled.set(holder, { key, size: sizeOf(box), said: saidOn(holder) });

/** What the box itself is: its style, look and texts. */
export const nameOf = (box: HTMLElement): string => [box.className, box.getAttribute("style"), statedColumns(box), box.textContent].join("|");

/** Settle the stage's first legend where it stands by CSS: a hand placement by its rule, any other free or corner box whole on the
 *  stage. The automatic legend has its own rules (lib/legendAutoPlace), and nothing stays said for it. */
export function settlePlaced(stage: HTMLElement, polar = false): void {
  const box = stage.querySelector<HTMLElement>(":scope > .qzk-legend:not(.qzk-more-legend)");
  if (!box || box.classList.contains("auto") || box.classList.contains("out")) { flag(stage, "data-lg-wide", false); return say(stage, null); }
  if (!box.getBoundingClientRect().width) return; // not laid out
  const said = box.style.getPropertyValue("--lg-k"), place = said.split(",").map(Number);
  const hand = place.length >= 4;
  const s = toBox(stage.getBoundingClientRect()), f = frameOf(stage), texts = hand ? drawnTexts(stage) : [];
  const key = JSON.stringify([nameOf(box), ...[s, f, ...texts].map((b) => b.map((v, k) => Math.round(v - s[k % 2]!)))]);
  if (!unsettled(stage, box, key)) return;
  const as = dropped.get(stage);
  if (!hand) settleBox(box, { region: s, texts });
  else if (as?.place !== said || !stillClear(box, as.columns, as.scale, s, texts)) settleHand(box, !polar && within(place) ? f : null, texts);
  settledFor(stage, box, key);
}

/** Lay `box` out as it was let go, and say whether it still stands whole on the stage and on no text there. */
function stillClear(box: HTMLElement, columns: number, scale: number, stage: Box, texts: readonly Box[]): boolean {
  const { at, tell } = layouts(box);
  wrap(box);
  const [x, y, w, h] = at()(columns, scale);
  const [x1, y1, covers] = freeSpot([x, y], [w, h], stage, texts, [], GAP);
  if (covers === 2 || Math.hypot(x1 - x, y1 - y) > GAP) return false;
  tell(columns, scale, x1 - x, y1 - y);
  return true;
}
