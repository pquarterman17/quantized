// The screen side of "a results table never covers the legend" (lib/tableLegendFit decides; the export's counterpart is
// calc/figure_table_legend.py). One decision per stage for its first app-placed table: it reads the live legend, measures what the
// legend would be at each text scale and column count, and applies the result as DERIVED state only: `--qz-lg-k`, `data-lg-cols` and
// `data-lg-pin` on the stage (shell.css, lib/legendAutoPlace) and the table's own box and text share. Nothing is saved, and the decision is
// made again from the natural legend whenever the table, the data, the legend or the frame changes, so every shrink or move goes when
// room appears (a resize, fewer curves, the table gone: `releaseLegendFit`).

import type uPlot from "uplot";

import type { LayerAt } from "../../lib/graphLayers";
import { placeLegend } from "../../lib/legendAutoPlace";
import { sayTableCoversLegend } from "../../store/tableLegendNote";
import { forceBeside } from "./tableBesideLive";
import type { TablePoints } from "../../lib/tableAutoFit";
import { planTableAndLegend } from "../../lib/tableLegendFit";
import { BESIDE_RELAXED_SHARE, LEGEND_FLOOR_PX } from "../../lib/tableLegendRule";

interface State { key: string; at: LayerAt; k: number; owner: uPlot }
const states = new WeakMap<HTMLElement, State>();
const LEGEND = ":scope > .qzk-legend:not(.out)";

function clearFit(stage: HTMLElement): void {
  stage.style.removeProperty("--qz-lg-k");
  delete stage.dataset.lgCols;
  delete stage.dataset.lgPin;
}

/** Give the legend its own size and place back (the table went, or stands somewhere else now). */
export function releaseLegendFit(stage: HTMLElement | null | undefined, u?: uPlot | null): void {
  const held = stage ? states.get(stage) : undefined;
  if (!stage || !held) return;
  if (u && held.owner !== u) return; // another panel's legend decision stands (a stack or row has one plot per panel)
  states.delete(stage);
  clearFit(stage);
  if (u) placeLegend(u, stage);
}

/** Where the stage's app-placed table stands and how big its text is, given the legend: `at` as asked when they do not meet. */
export function tableLegendPlan(
  stage: HTMLElement, u: uPlot, frame: { width: number; height: number }, at: LayerAt, points: TablePoints | null, key: string, id: string,
): { at: LayerAt; k: number } {
  // A panel's own legend (an x-break row's, drawn inside its last panel) when the stage has none of its own.
  const lg = stage.querySelector<HTMLElement>(LEGEND) ?? u.root?.parentElement?.querySelector<HTMLElement>(":scope > .qzk-legend") ?? null;
  if (!lg) {
    releaseLegendFit(stage, u);
    return { at, k: 1 };
  }
  const auto = lg.classList.contains("auto");
  // A legend the user placed is read where it really stands now (it runs past the frame when it is taller than it): a move of it
  // decides again. An auto legend's place is ours to set, so it is read from the natural state below.
  const now = lg.getBoundingClientRect();
  const stands = auto ? "" : [now.left, now.top, now.right, now.bottom].map(Math.round).join(",");
  const full = `${key}|${lg.className}|${lg.getAttribute("style") ?? ""}|${lg.textContent?.length ?? 0}|${stands}`;
  const held = states.get(stage);
  if (held && held.key === full) return { at: held.at, k: held.k };
  // From the natural legend: nothing the last decision did survives into this one.
  clearFit(stage);
  if (auto) placeLegend(u, stage);
  const over = u.over.getBoundingClientRect();
  const rect = lg.getBoundingClientRect();
  const legend = { x0: rect.left - over.left, y0: rect.top - over.top, x1: rect.right - over.left, y1: rect.bottom - over.top };
  const row = lg.querySelector<HTMLElement>(".it");
  const base = (row ? parseFloat(getComputedStyle(row).fontSize) : 0) || 15;
  const scaleFor = (scale: number): number => Math.min(1, Math.max(scale, LEGEND_FLOOR_PX / base));
  const sizeOf = (scale: number, cols: number): { w: number; h: number } => {
    stage.style.setProperty("--qz-lg-k", String(scaleFor(scale)));
    if (cols > 1) stage.dataset.lgCols = String(cols);
    else delete stage.dataset.lgCols;
    const r = lg.getBoundingClientRect();
    // A label cut at the legend's width is no fit: that size is not a candidate.
    const cut = Array.from(lg.querySelectorAll<HTMLElement>(".qzk-legend-label")).some((el) => el.scrollWidth > el.clientWidth + 1);
    return cut ? { w: Infinity, h: Infinity } : { w: r.width, h: r.height };
  };
  const plan = planTableAndLegend({ frame, at, legend, auto, sizeOf, points });
  clearFit(stage);
  if (plan.legend) {
    stage.style.setProperty("--qz-lg-k", String(scaleFor(plan.legend.scale)));
    if (plan.legend.cols > 1) stage.dataset.lgCols = String(plan.legend.cols);
    stage.dataset.lgPin = plan.legend.spot;
  }
  if (auto) placeLegend(u, stage);
  if (plan.covers) {
    // Nothing inside the plot is clear: beside it, the plot narrower than usual, if that avoids the overlap; only then say so.
    if (forceBeside(stage, u, id, BESIDE_RELAXED_SHARE)) return { at, k: 1 }; // decided again next frame, with this table beside
    sayTableCoversLegend();
  }
  states.set(stage, { key: full, at: plan.at, k: plan.k, owner: u });
  return { at: plan.at, k: plan.k };
}
