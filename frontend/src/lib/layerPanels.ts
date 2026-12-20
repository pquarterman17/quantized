// Which panel of a multi-panel view each graph layer belongs to (pure). A plot's layers (a results
// table, an inset graph, an image) are placed in the frame of the single plot. A view that shows the
// plot as several panels (stacked channels, an x-break row, a facet grid, an imported page's grid)
// has no such frame, so every layer is given ONE panel and its place in that panel's frame, or is
// left out with a reason. The screen (`Stage/PanelLayers`) and the vector export
// (`lib/layerPanelsSpec`, `lib/stackPageExport`) both read this plan, so they cannot disagree.
//
//   - A results table belongs to the panel that holds the fit curve it was made for (its saved `owner`; for
//     a table without one, the one saved fit whose values its cells print, lib/tableOwnerInfer): the stack's panel of that channel, a page's panel of that dataset and
//     channel. Its `at` is then a fraction of THAT panel's frame, exactly as the single plot's is of
//     the plot's: an app-placed table finds its clear spot or goes beside the panel, a table the user
//     placed keeps its place. An x-break row has one fitted series across every segment: its table
//     belongs to the LAST segment (beside the row). A facet grid has no panel that holds "the" curve,
//     and a table with no recorded owner is not on a panel in a stack or a page: both are left out.
//   - An inset or an image belongs to the panel that contains its whole rectangle when the frame is
//     divided evenly among the panels (a stack: equal bands; a break row: equal segments; a grid:
//     equal cells); its `at` is re-expressed in that panel. A rectangle across two panels is left out, and so is an inset
//     graph whose tick labels would not fit: they hang left of and below its plot area, so it needs `GUTTER_X` of the
//     frame's width at its left and `GUTTER_Y` of its height below it, inside its panel, and one smaller than
//     `MIN_INSET_W` x `MIN_INSET_H` of the frame has no room for its own axes. An x-break row shares its width
//     out in proportion to the segments' x spans, as the screen and the export both draw it.
//     A page whose panels sit at free page positions has no such division: its insets and images are
//     left out.

import type { GraphLayer, LayerAt, TableOwner } from "./graphLayersSanitize";
import { inferTableOwner } from "./tableOwnerInfer";
import type { Dataset } from "./types";

export type ViewPanels =
  | { kind: "stack"; datasetId: string; channels: readonly number[] }
  | { kind: "break"; count: number; /** The x span of each segment (the row shares its width out in proportion to them); equal when absent. */ spans?: readonly number[] }
  | { kind: "facet"; count: number }
  | { kind: "grid"; panels: readonly { datasetId: string; yKeys: readonly number[]; row: number; col: number }[]; free: boolean };

export interface PlacedLayer {
  /** The layer's position in the list given. */
  index: number;
  panel: number;
  layer: GraphLayer;
}
export interface LeftOutLayer {
  index: number;
  layer: GraphLayer;
  why: string;
}
export interface LayerPlan {
  placed: PlacedLayer[];
  leftOut: LeftOutLayer[];
}

const EPS = 1e-6;
/** Room (fractions of the whole frame) an inset graph's tick labels need left of and below its plot area. */
export const GUTTER_X = 0.06;
export const GUTTER_Y = 0.05;
/** The smallest inset plot area (fractions of the whole frame) that draws on the screen: a smaller one has no room for its own axes. */
export const MIN_INSET_W = 0.18;
export const MIN_INSET_H = 0.12;

/** Columns of a facet grid of `n` panels (as `facetGridSize`: sqrt-balanced). */
const facetCols = (n: number): number => Math.max(1, Math.ceil(Math.sqrt(n)));

/** Panel `i`'s rectangle [left, top, width, height] as fractions of the whole frame. */
function cellOf(view: ViewPanels, i: number): LayerAt | null {
  switch (view.kind) {
    case "stack": return [0, i / view.channels.length, 1, 1 / view.channels.length];
    case "break": {
      const spans = view.spans?.length === view.count && view.spans.every((s) => s > 0) ? view.spans : Array.from({ length: view.count }, () => 1);
      const total = spans.reduce((a, b) => a + b, 0);
      return [spans.slice(0, i).reduce((a, b) => a + b, 0) / total, 0, spans[i]! / total, 1];
    }
    case "facet": {
      const cols = facetCols(view.count);
      const rows = Math.ceil(view.count / cols);
      return [(i % cols) / cols, Math.floor(i / cols) / rows, 1 / cols, 1 / rows];
    }
    case "grid": {
      if (view.free) return null;
      const p = view.panels[i];
      if (!p) return null;
      const cols = Math.max(...view.panels.map((q) => q.col)) + 1;
      const rows = Math.max(...view.panels.map((q) => q.row)) + 1;
      return [p.col / cols, p.row / rows, 1 / cols, 1 / rows];
    }
  }
}

const countOf = (view: ViewPanels): number =>
  view.kind === "stack" ? view.channels.length : view.kind === "grid" ? view.panels.length : view.count;

/** The curve a table says it was made for (its one saved curve), when its column is still there. */
export function savedOwner(layer: GraphLayer): TableOwner | undefined {
  const c = layer.kind === "table" ? layer.curves?.[0] : undefined;
  return c && c.datasetId && c.yKey >= 0 ? { datasetId: c.datasetId, yKey: c.yKey } : undefined;
}

/** The panel that holds the fit curve of `owner`, or why it is unknown. */
function tablePanel(view: ViewPanels, owner: TableOwner | undefined): { panel: number } | { why: string } {
  if (view.kind === "break") return { panel: view.count - 1 };
  if (view.kind === "facet") return { why: "no panel of a facet grid holds the fitted curve" };
  if (!owner) return { why: "its fit is not recorded, so its panel is unknown" };
  if (view.kind === "stack") {
    const i = owner.datasetId === view.datasetId ? view.channels.indexOf(owner.yKey) : -1;
    return i >= 0 ? { panel: i } : { why: "the fitted curve is not one of the plotted channels" };
  }
  const hits = view.panels.flatMap((p, i) => (p.datasetId === owner.datasetId && p.yKeys.includes(owner.yKey) ? [i] : []));
  return hits.length === 1 ? { panel: hits[0]! } : { why: hits.length ? "more than one panel holds the fitted curve" : "no panel holds the fitted curve" };
}

/** `at` (a fraction of the whole frame) re-expressed in `cell`, or null when it is not wholly inside it. */
function inCell(at: LayerAt, cell: LayerAt): LayerAt | null {
  const [l, t, w, h] = at;
  const [cl, ct, cw, ch] = cell;
  if (l < cl - EPS || t < ct - EPS || l + w > cl + cw + EPS || t + h > ct + ch + EPS) return null;
  return [(l - cl) / cw, (t - ct) / ch, w / cw, h / ch];
}

/** Every layer's panel (and place in it) in `view`, or why it is left out. Input order is kept. */
export function planLayers(layers: readonly GraphLayer[], view: ViewPanels, datasets: readonly Dataset[] = []): LayerPlan {
  const plan: LayerPlan = { placed: [], leftOut: [] };
  const n = countOf(view);
  layers.forEach((layer, index) => {
    if (n === 0) return void plan.leftOut.push({ index, layer, why: "there is no panel to put it on" });
    if (layer.kind === "table") {
      const found = tablePanel(view, savedOwner(layer) ?? inferTableOwner(layer, datasets));
      if ("why" in found) plan.leftOut.push({ index, layer, why: found.why });
      else plan.placed.push({ index, panel: found.panel, layer });
      return;
    }
    if (layer.kind === "inset" && (layer.at[2] < MIN_INSET_W - EPS || layer.at[3] < MIN_INSET_H - EPS)) {
      return void plan.leftOut.push({ index, layer, why: "it is too small to draw in this view" });
    }
    let tight = false;
    for (let i = 0; i < n; i++) {
      const cell = cellOf(view, i);
      if (!cell) return void plan.leftOut.push({ index, layer, why: "the panels sit at free page positions" });
      const at = inCell(layer.at, cell);
      if (!at) continue;
      if (layer.kind === "inset" && (layer.at[0] - cell[0] < GUTTER_X - EPS || cell[1] + cell[3] - (layer.at[1] + layer.at[3]) < GUTTER_Y - EPS)) {
        tight = true; // wholly inside, but its tick labels would run onto the panel's own axis
        continue;
      }
      return void plan.placed.push({ index, panel: i, layer: { ...layer, at } });
    }
    plan.leftOut.push({ index, layer, why: tight ? "its tick labels do not fit in the panel" : "it spans more than one panel" });
  });
  return plan;
}

const NAME: Record<GraphLayer["kind"], string> = { table: "results table", inset: "inset graph", image: "image" };

/** One sentence naming what the view leaves out, or null when nothing is. `extra`: other marks the view does not draw
 *  (notes, shapes, shaded bands), each `[count, noun]`. */
export function leftOutNote(plan: LayerPlan, extra: readonly (readonly [number, string])[] = []): string | null {
  const parts = plan.leftOut.map((l) => `${NAME[l.layer.kind]} (${l.why})`);
  for (const [count, noun] of extra) if (count > 0) parts.push(`${count} ${noun}${count === 1 ? "" : "s"} (placed by data coordinates, which are not one panel's here)`);
  return parts.length ? `Not drawn in this view: ${parts.join("; ")}.` : null;
}
