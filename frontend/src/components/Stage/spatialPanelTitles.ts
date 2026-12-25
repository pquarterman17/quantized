// The panels' own titles on the stage (F-1614): the room `lib/panelTitles` makes for them in the layout, and their text in the page text
// layer. A title is drawn at Origin's ratio to the tick numbers, as every imported text (`lib/originTextSize`), and shrinks with the page.
import { FIGURE_FAMILY, figureFont } from "../../lib/figureFont";
import { titleWidth } from "../../lib/axisTitleFit";
import type { framedRects, Outsets } from "../../lib/framedLayout";
import type { SpatialPanel } from "../../lib/multipanel";
import { ratioOf } from "../../lib/originTextSize";
import { clearLabelAt, pageLabelXY, type PixelRect } from "../../lib/panelLayout";
import { SCREEN_TICK_PX } from "../../lib/plotTemplates";
import { ridingLegend, yieldAbove } from "../../lib/legendAboveRoom";
import { legendsInTheWay, panelTitles, TITLE_LINE, type PlacedTitle, type TitledPanel } from "../../lib/panelTitles";

/** A title is never larger than this, px (the Stat Stage's own ceiling, `STAT_TEXT_MAX_PX.plotTitle`). */
const MAX_PX = 36;
/** uPlot's own margin over a plot with no top axis holds no text; anything taller is a top axis' numbers. */
const BARE_TOP = 20;

const measure = (text: string, px: number): number => titleWidth(text, figureFont(px)) ?? text.length * px * 0.55;

function titled(panels: readonly SpatialPanel[], frames: readonly PixelRect[], out: readonly Outsets[], textPx: number, s: number, divs: readonly (HTMLElement | undefined)[] = []): TitledPanel[] {
  return panels.map((p, i) => ({
    rect: frames[i],
    out: { ...out[i], t: out[i].t > BARE_TOP ? out[i].t : 0 },
    title: p.title?.text ?? "",
    px: Math.min(MAX_PX, textPx * ratioOf(p.title?.pt, p.title?.tick)) * s,
    parent: p.inset?.parent ?? -1,
    held: !!p.placed,
    avoid: p.title ? panels.flatMap((q, j) => (q.pageLabels ?? []).map((l) => {
      const px = textPx * s;
      const at = clearLabelAt(frames[j], pageLabelXY(frames[j], l), l.text, px);
      return { left: at.x, top: at.y, width: l.text.length * px * 0.6, height: px * 1.3 };
    })) : [],
    riding: p.title ? ridingLegend(divs[i]) : [],
  }));
}

/** The layout's frames with room made for the panels' titles, in the layout's own px; the same array on a page without one. */
export function titledRects(panels: readonly SpatialPanel[], at: NonNullable<ReturnType<typeof framedRects>>, out: readonly Outsets[], width: number, textPx: number, s: number, divs?: readonly (HTMLElement | undefined)[]): PixelRect[] {
  if (!panels.some((p) => p.title)) return at.rects;
  const host = at.rects.map((r) => ({ ...r, left: r.left + at.ml, top: r.top + at.mt }));
  return panelTitles(titled(panels, host, out, textPx, s, divs), 0, width, measure).rects.map((r) => ({ ...r, left: r.left - at.ml, top: r.top - at.mt }));
}

/** Draw every panel's title into `layer` (replacing the last ones) over its frame. */
export function drawPanelTitles(layer: HTMLElement, panels: readonly SpatialPanel[], frames: readonly PixelRect[], out: readonly Outsets[], width: number, textPx: number | undefined, s: number, ink: string, divs: readonly (HTMLElement | undefined)[] = []): (PlacedTitle | null)[] {
  layer.querySelector(".qz-panel-titles")?.remove();
  if (!panels.some((p) => p.title)) return [];
  const ps = titled(panels, frames, out, textPx ?? SCREEN_TICK_PX, s, divs);
  const { titles } = panelTitles(ps, 0, width, measure, false);
  legendsInTheWay(ps, titles, 0, width, measure).forEach((i) => yieldAbove(divs[i]!.parentElement!, divs[i]!));
  const box = document.createElement("div");
  box.className = "qz-panel-titles";
  box.style.cssText = "position:absolute;inset:0;pointer-events:none";
  titles.forEach((t, i) => {
    if (!t) return;
    const el = document.createElement("div");
    el.textContent = t.lines.join("\n");
    el.title = panels[i].title!.text;
    el.dataset.panelTitle = String(i);
    el.style.cssText = `position:absolute;pointer-events:auto;white-space:pre;text-align:center;font:${t.px}px/${TITLE_LINE} ${FIGURE_FAMILY};color:${ink};left:${t.left}px;top:${t.top}px;width:${t.width}px`;
    box.appendChild(el);
  });
  layer.appendChild(box);
  return titles;
}
