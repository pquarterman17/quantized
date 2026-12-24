// The room of a page panel's legend ABOVE its frame: added to the panel's top band for the layout, and checked again on the drawn
// legend, which takes fewer columns, then smaller text (to 70 %), and then stands inside its frame (`data-lg-in`) rather than on
// another panel, another legend or off the page. Only the lazy multi-panel stage, the above-frame seats and the polar stage import this.

import type { Outsets } from "./framedLayout";
import type { SpatialPanel } from "./multipanel";
import { ownerDoc } from "./ownDocument";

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

/** Say on `stage` how many columns its above-frame legend of `stated` takes and how small (the above-frame rules read them). */
export const stageSet = (stage: HTMLElement, stated: number) => (columns: number, scale: number): void => {
  if (columns < stated) stage.style.setProperty("--qz-lg-n", String(columns));
  else stage.style.removeProperty("--qz-lg-n");
  if (scale < 1) stage.style.setProperty("--qz-lg-fit", String(scale));
  else stage.style.removeProperty("--qz-lg-fit");
};

/** Write on a panel's element the height its above-frame legend needs (lines of text at `fs` px), where its `slot` has that room:
 *  at most `SHARE` of its height. A taller one gets none, and then stands inside its frame. */
export function reserveAbove(div: HTMLElement, p: Pick<SpatialPanel, "legendFrameXY" | "legendColumns" | "legendTitle">, entries: readonly { label: string }[], fs: number, slot: { width: number; height: number }): void {
  delete div.dataset.lgAbove;
  if (!p.legendFrameXY || p.legendFrameXY[1] >= 0) return;
  const shown = entries.filter((e) => e.label !== "");
  const widest = Math.max(1, ...shown.map((e) => e.label.length)) * 0.55 * fs + 3 * fs; // a name, its swatch and the gap
  const columns = Math.max(1, Math.min(p.legendColumns ?? 1, shown.length, Math.floor(slot.width / widest)));
  const lines = Math.ceil(shown.length / columns) + (p.legendTitle ? 1 : 0);
  const height = lines ? Math.ceil(lines * fs * 1.1 + (lines - 1) * fs * 0.27) + 2 : 0;
  if (height && height <= SHARE * slot.height) div.dataset.lgAbove = String(height);
}

/** `out` with each panel's above-frame legend added to its top band; `out` itself when there is none. */
export function withAboveLegends(out: readonly Outsets[], divs: readonly (HTMLElement | undefined)[]): readonly Outsets[] {
  const room = out.map((_, i) => Number(divs[i]?.dataset.lgAbove) || 0);
  return room.some(Boolean) ? out.map((o, i) => ({ ...o, t: o.t + room[i]! })) : out;
}

/** Whether an above-frame panel legend is inside the page's host and on no other panel. */
function clear(el: HTMLElement): boolean {
  const panel = el.closest<HTMLElement>(".qzk-spatial-panel");
  const host = panel?.parentElement;
  if (!panel || !host) return true;
  const b = el.getBoundingClientRect();
  let box: HTMLElement | null = host; // the panels' host can be 0 wide (they are all absolute): the page is what holds it
  while (box && !(box.getBoundingClientRect().width > 0)) box = box.parentElement;
  const s = (box ?? ownerDoc(host).body).getBoundingClientRect();
  if (b.left < s.left - 1 || b.right > s.right + 1 || b.top < s.top - 1) return false;
  const legends = [...host.querySelectorAll<HTMLElement>(".qzk-spatial-legend:not([data-lg-in])")];
  if (legends.some((other) => {
    const o = other.getBoundingClientRect();
    return other !== el && b.left < o.right - 1 && b.right > o.left + 1 && b.top < o.bottom - 1 && b.bottom > o.top + 1;
  })) return false;
  return ![...host.querySelectorAll<HTMLElement>(":scope > .qzk-spatial-panel")].some((other) => {
    const o = other.getBoundingClientRect();
    return other !== panel && !other.contains(panel) && b.left < o.right - 1 && b.right > o.left + 1 && b.top < o.bottom - 1 && b.bottom > o.top + 1 && o.top < b.top;
  });
}

/** A legend with no room above, now inside its `frame`: the export's ladder (`figure_legend_seat._inside`). Fewer columns, then
 *  smaller text (to 70 %), until it is no wider and no taller than the frame; names wrap when even one small column is too wide. */
export function fitInside(box: HTMLElement, frame: DOMRect, stated: number, set: (columns: number, scale: number) => void, wrap: (on: boolean) => void): void {
  let low: { n: number; scale: number; height: number } | null = null; // narrow enough though too tall: the lowest
  for (const scale of [1, 0.9, 0.8, 0.7]) {
    for (let n = stated; n > 0; n--) {
      set(n, scale);
      const b = box.getBoundingClientRect();
      if (b.width > frame.width - 4) continue;
      if (b.height <= frame.height - 4) return;
      if (!low || b.height < low.height) low = { n, scale, height: b.height };
    }
  }
  set(low?.n ?? 1, low?.scale ?? 0.7);
  if (!low) wrap(true);
}

/** Fit a page panel's legend of `stated` columns: no name breaks, and above its frame it is clear of the page's edge and other panels. */
export function fitPanelLegend(el: HTMLElement, stated: number, above: boolean): void {
  const grid = el.querySelector<HTMLElement>(".qzk-legend-grid");
  const most = Math.min(stated, el.querySelectorAll(".it[data-display]").length || 1);
  const wraps = () => [...el.querySelectorAll<HTMLElement>(".it")].some((it) => it.offsetHeight > 1.7 * parseFloat(getComputedStyle(it).fontSize));
  const panel = el.closest<HTMLElement>(".qzk-spatial-panel");
  const small = () => !panel || el.getBoundingClientRect().height <= SHARE * panel.getBoundingClientRect().height + 1;
  const fits = () => !wraps() && (!above || (small() && clear(el)));
  const set = (n: number, scale: number) => {
    if (scale < 1) el.style.setProperty("--qz-lg-fit", String(scale));
    else el.style.removeProperty("--qz-lg-fit");
    grid?.style.setProperty("--lg-n", String(n));
  };
  el.removeAttribute("data-lg-in");
  el.removeAttribute("data-lg-wrap");
  if (!above) {
    for (let n = most; n > 0; n--) {
      set(n, 1);
      if (fits()) return;
    }
    return;
  }
  if (ladder(most, set, fits)) return;
  el.setAttribute("data-lg-in", "");
  const frame = panel?.querySelector<HTMLElement>(".u-over") ?? panel;
  if (frame) fitInside(el, frame.getBoundingClientRect(), most, set, (on) => el.toggleAttribute("data-lg-wrap", on));
}
