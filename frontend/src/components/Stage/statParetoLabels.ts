// The Pareto's category names under the bars (no table): upright when every name fits its slot, else turned 45
// degrees (90 when the slots are narrower than 45-degree lines need) with only every `step`-th kept and the axis
// caption saying so (`lib/categoryLabelStep`, the shared thinning rule; export twin `calc/figure_pareto.py`).
// Names that fit draw exactly as they always did. With the table on, the names are the table's column headers and
// `statRenderPareto` keeps its own cut-to-the-slot header (an ellipsis marks a cut name). Lazy only.

import { categoryLabelPlan, showsLabel, withLabelHint } from "../../lib/categoryLabelStep";
import { labelWidth } from "./statLabelMetrics";
import type { Rect } from "./statRender";
import { LEGACY_TEXT, figureFont } from "../../lib/niceTicks";

/** Everything below was drawn for 10 px names; at `tick` px each distance grows by this share. */
const grow = (tick: number): number => tick / 10;

const LINE = 11; // px per 10px label line (the shared category axis' line height)
const TOP = 6; // names start this far under the plot
const CAPTION = 14; // gap from the names to the caption (the upright layout's own)

export interface ParetoLabelLayout {
  rotation: number;
  step: number;
  /** How far under the plot the names reach, px (the upright layout's one line, `LINE`, when rotation is 0). */
  depth: number;
}

/** The layout of `labels` in a plot `plotW` px wide. */
export function paretoLabelLayout(labels: readonly string[], plotW: number, tick = 10): ParetoLabelLayout {
  const pitch = plotW / Math.max(1, labels.length);
  const widest = Math.max(0, ...labels.map(labelWidth)) * grow(tick);
  const line = Math.round(LINE * grow(tick));
  const { rotation, step } = categoryLabelPlan(widest, pitch, line);
  if (rotation === 0) return { rotation, step, depth: line };
  const theta = (rotation * Math.PI) / 180;
  return { rotation, step, depth: Math.ceil(widest * Math.sin(theta) + line * Math.cos(theta)) };
}

/** The bottom margin the layout needs: the plain margin for upright names, more for turned ones. */
export function paretoLabelBottom(plain: number, layout: ParetoLabelLayout, tick = 10): number {
  return layout.rotation === 0 ? plain : Math.max(plain, TOP + layout.depth + Math.round(CAPTION * grow(tick)) + (tick === 10 ? 18 : tick + 10));
}

/** Draw the names (turned ones end on their tick, as the shared axis and matplotlib's `ha="right"` do) and the
 *  caption, with the step's hint appended. `labels` are every category, in bar order. */
export function drawParetoLabels(
  ctx: CanvasRenderingContext2D, rect: Rect, labels: readonly string[], layout: ParetoLabelLayout,
  caption: string, sx: (k: number) => number, ink: string, muted: string,
) {
  const t = rect.t ?? LEGACY_TEXT;
  const base = rect.y + rect.h + TOP;
  ctx.font = figureFont(t.tick);
  ctx.fillStyle = muted;
  labels.forEach((s, k) => {
    if (!showsLabel(k, layout.step)) return;
    if (layout.rotation === 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(s, sx(k), base);
      return;
    }
    ctx.save();
    ctx.translate(sx(k), base);
    ctx.rotate((-layout.rotation * Math.PI) / 180);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(s, 0, 0);
    ctx.restore();
  });
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = figureFont(t.title);
  const y = layout.rotation === 0 ? base + layout.depth + 5 : base + layout.depth + Math.round(CAPTION * grow(t.tick)) - 4;
  ctx.fillText(withLabelHint(caption, layout.step), rect.x + rect.w / 2, y);
}
