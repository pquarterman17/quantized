// The legends of a page's panels that stand ABOVE their frames: the room they get in the page's layout, and where each ends up. One
// decision for the whole page, the export's for placed panels (`figure_legend_seat`): a legend is no wider than its own panel's frame
// and takes at most 30 % of its height; it stands on its frame, over the factor or beside the page letter there if one is in the way, and on
// no number, title, letter, frame or other legend of the page. Else it takes fewer columns, then smaller text (to 70 %), and then
// stands inside its frame (`data-lg-in`), fitted by the rule of every placed legend (lib/legendSettle), and its room is given back.
// Only the lazy multi-panel stage, the single plot's seat and the polar stage import this.

import type { Outsets } from "./framedLayout";
import { flag, GAP, nameOf, drawnTexts, say, settleBox, statedColumns, toBox } from "./legendSettle";
import { freeSpot, type Box } from "./legendSpot";
import type { SpatialPanel } from "./multipanel";
import { NOTE_PAD_PX } from "./noteKeepInFrame";
import { ownerDoc } from "./ownDocument";
import type { PixelRect } from "./panelLayout";

/** The share of its slot's height a legend above the frame may take (the export's, `figure_legend_seat._SHARE`). */
export const SHARE = 0.3;

/** The ladder above a frame: the stated columns down to one, then smaller text (to 70 %). Stops at the first that `fits`. */
export function ladder(stated: number, set: (columns: number, scale: number) => void, fits: () => boolean): boolean {
  for (const scale of [1, 0.9, 0.8, 0.7]) {
    for (let n = stated; n > 0; n--) {
      set(n, scale);
      if (fits()) return true;
    }
  }
  return false;
}

type AboveSpec = Pick<SpatialPanel, "legendFrameXY" | "legendColumns" | "legendTitle">;

/** The height a panel's above-frame legend of these `labels` needs at text size `fs` over a frame `width` wide, in the same unit (an
 *  estimate: the names are not measured yet). 0 for a legend that does not stand above. */
export function aboveHeight(p: AboveSpec, labels: readonly string[], fs: number, width: number): number {
  if (!p.legendFrameXY || p.legendFrameXY[1] >= 0) return 0;
  const shown = labels.filter((l) => l !== "");
  const widest = Math.max(1, ...shown.map((l) => l.length)) * 0.55 * fs + 3 * fs; // a name, its swatch and the gap
  const columns = Math.max(1, Math.min(p.legendColumns ?? 1, shown.length, Math.floor(width / widest)));
  const lines = Math.ceil(shown.length / columns) + (p.legendTitle ? 1 : 0);
  return lines ? lines * fs * 1.1 + (lines - 1) * fs * 0.27 : 0;
}

/** Write on a panel's element the height its above-frame legend needs, where its `slot` has that room. A taller one gets none. */
export function reserveAbove(div: HTMLElement, p: AboveSpec, entries: readonly { label: string }[], fs: number, slot: { width: number; height: number }): void {
  const height = aboveHeight(p, entries.map((e) => e.label), fs, slot.width);
  if (height && height + GAP <= SHARE * slot.height) div.dataset.lgAbove = String(Math.ceil(height) + GAP);
  else delete div.dataset.lgAbove;
}

/** `out` with each panel's above-frame legend added to its top band; `out` itself when there is none. */
export function withAboveLegends(out: readonly Outsets[], divs: readonly (HTMLElement | undefined)[]): readonly Outsets[] {
  const room = out.map((_, i) => Number(divs[i]?.dataset.lgAbove) || 0);
  return room.some(Boolean) ? out.map((o, i) => ({ ...o, t: o.t + room[i]! })) : out;
}

interface Page {
  /** What was decided for: the page's size, its legends and its letters. */
  key: string;
  /** The panels whose legend found no place above for this key: they stay inside, so the page comes to rest. */
  inside: Set<HTMLElement>;
  passes: number;
  /** When it was last looked at, ms: the passes of one coming to rest are counted, not those of the page's life. */
  at: number;
  /** The panels' elements: a page drawn anew (a legend hidden and shown) is another page. */
  divs: readonly HTMLElement[];
  /** The boxes as the last pass left them. */
  seen: string;
  /** The same of the legends alone, from their own frames: what the panels' titles were placed beside. */
  rides?: string;
}
const pages = new WeakMap<HTMLElement, Page>();
const layouts = new WeakMap<HTMLElement, { lay: () => void; titled: boolean }>();
const REST_MS = 1000;
const MAX_PASSES = 8; // a page is laid out again for its legends' real heights, and its letters settle twice: bounded

/** `lay` lays the panels of `host` out again after the room of a legend changed; on a page with panel titles (`titled`) after its place did too. */
export const onPageRoom = (host: HTMLElement, lay: () => void, titled = false): void => void layouts.set(host, { lay, titled });

/** The panel's legend as it stands above its frame, from that frame's corner: its title keeps beside it or over it (`lib/panelTitles`). */
export function ridingLegend(div: HTMLElement | undefined): PixelRect[] {
  const box = div?.querySelector<HTMLElement>('.qzk-spatial-legend-layer:not([data-lg-in]) > .qzk-spatial-legend[style*="--lg-a"]');
  const b = box?.getBoundingClientRect(), f = b?.width ? div!.querySelector(".u-over")?.getBoundingClientRect() : undefined;
  return b && f ? [{ left: b.left - f.left, top: b.top - f.top, width: b.width, height: b.height }] : [];
}

/** The legend of panel `div` gives its place above the frame up (its panel's title has no other): it stands inside from now on. */
export function yieldAbove(host: HTMLElement, div: HTMLElement): void {
  const at = pages.get(host);
  if (!at || at.inside.has(div)) return;
  at.inside.add(div);
  at.seen = "";
  queueMicrotask(() => seatPage(host));
}

/** The box the page's panels stand in, client px (their host can be 0 wide: they are all absolute). */
function pageBox(host: HTMLElement): Box {
  let box: HTMLElement | null = host;
  while (box && !(box.getBoundingClientRect().width > 0)) box = box.parentElement;
  return toBox((box ?? ownerDoc(host).body).getBoundingClientRect());
}

const round = (b: readonly number[]): number[] => b.map(Math.round);

/** Seat every above-frame legend of the page in `host`; a call that finds nothing changed writes nothing. */
export function seatPage(host: HTMLElement): void {
  const panels = [...host.querySelectorAll<HTMLElement>(":scope > .qzk-spatial-panel")].map((div) => ({
    div, box: div.querySelector<HTMLElement>('.qzk-spatial-legend[style*="--lg-a"]'), frame: div.querySelector<HTMLElement>(".u-over")?.getBoundingClientRect(),
  }));
  const held = panels.flatMap(({ div, box, frame }) => (box && frame && frame.height > 0 && box.getBoundingClientRect().width > 0 ? [{ div, box, frame: toBox(frame) }] : []));
  if (!held.length) return;
  const page = pageBox(host);
  const letters = [...host.querySelectorAll<HTMLElement>("[data-page-label]")];
  const key = JSON.stringify([Math.round(page[2] - page[0]), Math.round(page[3] - page[1]), held.map((h) => nameOf(h.box)), letters.map((l) => l.textContent)]);
  const state = () => JSON.stringify([held.map((h) => [round(toBox(h.box.getBoundingClientRect())), round(h.frame)]), letters.map((l) => round(toBox(l.getBoundingClientRect())))]);
  let at = pages.get(host);
  const now = performance.now();
  if (at?.key === key && at.divs.length === held.length && held.every((h, i) => h.div === at!.divs[i])) {
    if (at.seen === state()) return;
    if (now - at.at > REST_MS) at.passes = 0;
    if (at.passes >= MAX_PASSES) return;
    at.passes += 1;
    at.at = now;
  } else pages.set(host, (at = { key, inside: new Set(), passes: 1, seen: "", at: now, divs: held.map((h) => h.div) }));

  const texts = drawnTexts(host);
  const frames = panels.flatMap((p) => (p.frame ? [toBox(p.frame)] : []));
  const taken: Box[] = [];
  let moved = false;
  for (const { div, box, frame } of held) {
    const layer = box.parentElement!;
    const stated = Math.min(statedColumns(box), box.querySelectorAll(".it[data-display]").length || 1);
    const set = (n: number, scale: number) => say(layer, n < statedColumns(box) ? n : null, scale);
    const room = Number(div.dataset.lgAbove) || 0;
    flag(layer, "data-lg-in", false);
    // up to the page's top, or the frame over this one: never over another panel
    const top = Math.max(page[1], ...frames.filter((f) => f[3] <= frame[1] && f[0] < frame[2] && f[2] > frame[0]).map((f) => f[3]));
    const spot: [number, number][] = []; // how far it moves to stand clear
    let need = 0, first = true; // the height of the first that is small enough, and whether it is still that one's turn
    const above = !at.inside.has(div) && ladder(stated, set, () => {
      const b = toBox(box.getBoundingClientRect()), w = b[2] - b[0], h = b[3] - b[1];
      if (w > frame[2] - frame[0] + 1 || h + GAP > SHARE * (frame[3] - frame[1])) return false;
      first = !need;
      need ||= Math.max(1, Math.ceil(h + 2 * GAP - (frame[1] - b[3]))); // over what its panel has above the frame already
      const [x, y, covers] = freeSpot([b[0], frame[1] - GAP - h], [w, h], [frame[0], top, Math.max(frame[2], frame[0] + w), frame[1] - GAP], [...texts, ...frames, ...taken], [], GAP);
      if (covers === 0) spot.push([x - b[0], y - b[1]]);
      return covers === 0;
    });
    if (need > room + 1 && !(above && first) && outermost(frame, frames)) {
      div.dataset.lgAbove = String(need); // the page can make it the room it lacks: judged again when it has
      moved = true;
      say(layer, null);
      continue;
    }
    if (above) {
      const [dx, dy] = spot[0]!;
      const b = box.getBoundingClientRect(), n = Number(layer.style.getPropertyValue("--qz-lg-n")) || null;
      say(layer, n, Number(layer.style.getPropertyValue("--qz-lg-fit")) || 1, dx, dy);
      taken.push([b.left + dx, b.top + dy, b.right + dx, b.bottom + dy]);
      continue;
    }
    at.inside.add(div);
    flag(layer, "data-lg-in", true);
    if (room) { delete div.dataset.lgAbove; moved = true; } // nothing stands there: the frames take it back
    const own = texts.concat(taken);
    settleBox(box, { region: frame, texts: letters.map((l) => toBox(l.getBoundingClientRect())), beyond: { region: page, texts: own } });
    taken.push(toBox(box.getBoundingClientRect())); // (one larger than its frame reaches past it)
  }
  at.seen = state();
  const layout = layouts.get(host);
  const rides = layout?.titled ? JSON.stringify(held.map((h) => ridingLegend(h.div).map((r) => round([r.left, r.top, r.width, r.height])))) : at.rides;
  if (moved || rides !== at.rides) {
    at.rides = rides;
    layout?.lay();
    queueMicrotask(() => seatPage(host)); // the plots take their new size in a microtask of their own, before this one
  }
}

/** Whether a frame is in the page's top row: the one the layout gives room over (`framedRects`). */
const outermost = (frame: Box, all: readonly Box[]): boolean => frame[1] <= Math.min(...all.map((f) => f[1])) + 1;

/** Fit a page panel's legend that is not above its frame and has `stated` columns: fewer until no name breaks and the box is no wider
 *  than its frame (a grid's tracks never wrap: it just grows). */
export function fitPanelLegend(el: HTMLElement, stated: number): void {
  const layer = el.parentElement!;
  const most = Math.min(stated, el.querySelectorAll(".it[data-display]").length || 1);
  const wraps = () => [...el.querySelectorAll<HTMLElement>(".it")].some((it) => it.offsetHeight > 1.7 * parseFloat(getComputedStyle(it).fontSize));
  const over = el.closest(".qzk-spatial-panel")?.querySelector<HTMLElement>(".u-over");
  const wide = () => el.scrollWidth > el.clientWidth + 1 || (!!over?.offsetWidth && el.offsetWidth > over.offsetWidth - 2 * NOTE_PAD_PX);
  for (let n = most; n > 0; n--) {
    say(layer, n < stated ? n : null);
    if (!wraps() && !wide()) return;
  }
}
