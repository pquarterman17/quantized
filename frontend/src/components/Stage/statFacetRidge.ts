// A faceted ridgeline names its groups and its value axis ONCE for the whole figure, as the export does
// (`calc/figure_facets_dist3.py`: one centred x title; the legend of the first panel). Every panel is
// drawn from the same level universe, so a level keeps one colour in every panel and the first panel's
// legend reads for all of them, provided it lists every group any panel shows. When it does not (a panel
// with a group the first lacks) each panel keeps its own legend: a legend that omits a drawn group would
// be worse than a repeated one. The screen (`StatStagePlot`) and the export (`statFacetVariantExport`)
// both call these, so they cannot disagree.

import type { RidgelineDraw } from "./statRenderRidgeline";
import type { StatDrawData } from "./statRender";

const isRidge = (d: StatDrawData | null): d is RidgelineDraw => d?.mode === "ridgeline";

/** True when every panel is a ridgeline and the first panel's groups include every other panel's. */
function firstPanelNamesAll(draws: readonly (StatDrawData | null)[]): boolean {
  if (draws.length < 2 || !draws.every(isRidge)) return false;
  const first = new Set((draws[0] as RidgelineDraw).labels);
  return draws.every((d) => (d as RidgelineDraw).labels.every((l) => first.has(l)));
}

/** The panels with the legend on the first panel only, when that panel can name every group (else unchanged). */
export function singleRidgeLegend<T extends { draw: StatDrawData | null }>(facets: readonly T[]): T[] {
  if (!firstPanelNamesAll(facets.map((f) => f.draw))) return [...facets];
  return facets.map((f, i) => (i === 0 || !isRidge(f.draw) ? f : { ...f, draw: { ...f.draw, legend: false } }));
}

/** The one x title of a faceted ridgeline grid (the panels' shared value label), or null for any other grid. */
export function sharedRidgeXTitle(facets: readonly { draw: StatDrawData | null }[]): string | null {
  const draws = facets.map((f) => f.draw);
  return draws.length && draws.every(isRidge) ? (draws[0] as RidgelineDraw).valueLabel : null;
}

/** The panels without their own x title (the grid draws one for all). */
export function withoutRidgeXTitle<T extends { draw: StatDrawData | null }>(facets: readonly T[]): T[] {
  return facets.map((f) => (isRidge(f.draw) ? { ...f, draw: { ...f.draw, xTitle: false } } : f));
}
