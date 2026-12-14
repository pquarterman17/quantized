// The shared Y titles of a spatial page (`lib/panelSharedTitle.ts`) on the stage: which panels give up their own title, and the DOM
// text the page's text layer draws over each group instead.
import type { SpatialPanel } from "../../lib/multipanel";
import type { PixelRect } from "../../lib/panelLayout";
import { sharedYTitles, type SharedTitle } from "../../lib/panelSharedTitle";

/** The groups for panels laid out in `rects`; `info[i]` is panel i's measured title (`panelBandInfo`). */
export function decideSharedTitles(
  panels: readonly SpatialPanel[],
  rects: readonly PixelRect[],
  info: readonly { yTitlePx: number; yEm?: number }[],
  /** Each panel's Y title as drawn (the whole text, before the fit wrapped it), "" = none. */
  titles: readonly string[],
): SharedTitle[] {
  return sharedYTitles(panels.map((p, i) => ({
    rect: rects[i],
    label: titles[i] ?? "",
    px: info[i]?.yTitlePx ?? 14,
    em: info[i]?.yEm,
    inset: !!p.inset,
  })));
}

/** Draw each group's title into `layer` (replacing the last ones), centred on the group's frames and standing left of the owner's tick
 *  band: `frames` are the plot areas in host px, `bandL[i]` panel i's left band (tick labels, no title). */
export function drawSharedTitles(
  layer: HTMLElement,
  titles: readonly SharedTitle[],
  frames: readonly PixelRect[],
  bandL: readonly number[],
  px: readonly number[],
  ink: string,
): void {
  layer.querySelector(".qz-shared-titles")?.remove();
  if (!titles.length) return;
  const box = document.createElement("div");
  box.className = "qz-shared-titles";
  box.style.cssText = "position:absolute;inset:0;pointer-events:none";
  for (const t of titles) {
    const f = t.members.map((j) => frames[j]);
    const top = Math.min(...f.map((r) => r.top));
    const bottom = Math.max(...f.map((r) => r.top + r.height));
    const size = px[t.owner] * t.scale;
    const el = document.createElement("div");
    el.textContent = t.text;
    el.title = t.label;
    el.style.cssText = `position:absolute;pointer-events:auto;white-space:nowrap;line-height:1;font:${size}px var(--font-figure, Arimo, Arial, sans-serif);color:${ink};` +
      `left:${Math.min(...t.members.map((j) => frames[j].left - bandL[j])) - size * 0.9}px;top:${(top + bottom) / 2}px;transform:translate(-50%,-50%) rotate(-90deg)`;
    box.appendChild(el);
  }
  layer.appendChild(box);
}
