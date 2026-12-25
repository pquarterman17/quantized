// The export side of "layers in a multi-panel view" (lib/layerPanels decides; this writes the request).
// An x-break row and a facet grid post ONE figure request, whose `overrides.layers` lists every layer of
// the plot. This gives each placed layer its panel (`panel`, and `at` as a fraction of that panel) and
// removes the ones the view leaves out, saying which in one sentence (the export's note). A per-channel
// stack and a page post one request per panel instead: `panelLayers` hands them each panel's list.
// Imported only by the lazily loaded export commands.

import type { FigurePageSpec } from "./api/figurePage";
import type { FigureSpec } from "./api/figures";
import { sanitizeLayers, type GraphLayer } from "./graphLayers";
import { layersWire, type LayerWire } from "./graphLayersWire";
import type { Dataset } from "./types";
import { leftOutNote, planLayers, type LayerPlan, type ViewPanels } from "./layerPanels";

/** Marks a multi-panel view does not draw at all (placed by data coordinates), as `[count, noun]` pairs. */
export function unplacedMarks(o: FigureSpec["overrides"]): [number, string][] {
  return [
    [o?.annotations?.length ?? 0, "note"],
    [o?.shapes?.length ?? 0, "shape"],
    [o?.region_shades?.length ?? 0, "shaded region"],
  ];
}

/** The panels a flat request draws as one figure (a facet grid, an x-break row), or null for a single plot. */
export function flatViewPanels(spec: FigureSpec): ViewPanels | null {
  if (spec.facets?.length) return { kind: "facet", count: spec.facets.length };
  const breaks = spec.overrides?.x_breaks;
  if (!breaks?.length) return null;
  const spans = breakSpans(xColumn(spec), breaks);
  return { kind: "break", count: spans.length, spans };
}

/** The x column a flat request plots against (`x_key` a column, else the time column). */
function xColumn(spec: FigureSpec): number[] {
  const k = spec.x_key;
  const d = spec.dataset;
  const col = typeof k === "number" ? d.values.map((r) => r[k]) : d.time;
  return col.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
}

/** The x span of each segment the export draws (`calc/figure_break._visible_bounds`: segments with data, clamped to the data). */
export function breakSpans(x: readonly number[], breaks: readonly (readonly [number, number])[]): number[] {
  if (!x.length) return [1];
  const [lo, hi] = [Math.min(...x), Math.max(...x)];
  const segs: [number, number][] = [];
  let from = -Infinity;
  for (const [b0, b1] of breaks) { segs.push([from, b0]); from = b1; }
  segs.push([from, Infinity]);
  const spans = segs.filter(([a, b]) => x.some((v) => v >= a && v <= b)).map(([a, b]) => Math.max(Math.min(b, hi) - Math.max(a, lo), 1e-9));
  return spans.length ? spans : [Math.max(hi - lo, 1e-9)];
}

/** `layers` is the plot's layer list the request's wire was made from (same order). A wire that no longer matches it is dropped whole. */
export function withPanelLayers(spec: FigureSpec, layers: unknown, datasets: readonly Dataset[] = []): { spec: FigureSpec; note: string | null } {
  const view = flatViewPanels(spec);
  const wire = spec.overrides?.layers;
  if (!view) return { spec, note: null };
  const sane = sanitizeLayers(layers);
  const marks = unplacedMarks(spec.overrides);
  if (!wire?.length) return { spec, note: leftOutNote({ placed: [], leftOut: [] }, marks) };
  if (wire.length !== sane.length) {
    const rest = { ...spec.overrides };
    delete rest.layers;
    return { spec: { ...spec, overrides: rest }, note: "Not drawn in this view: the graph's layers (they changed while the figure was being made)." };
  }
  const plan = planLayers(sane, view, datasets);
  const next: LayerWire[] = plan.placed.map((p) => ({ ...wire[p.index]!, at: [...p.layer.at], panel: p.panel }) as LayerWire);
  const overrides = { ...spec.overrides };
  if (next.length) overrides.layers = next;
  else delete overrides.layers;
  return { spec: { ...spec, overrides }, note: leftOutNote(plan, marks) };
}

/** A stack's or page's per-panel wire lists: `lists[p]` are the layers on panel `p` (their `at` in that panel), in layer order. */
export function panelLayers(
  wire: readonly LayerWire[] | undefined, layers: readonly GraphLayer[], view: ViewPanels, datasets: readonly Dataset[] = [],
): { lists: LayerWire[][]; plan: LayerPlan | null } {
  const n = view.kind === "stack" ? view.channels.length : view.kind === "grid" ? view.panels.length : view.count;
  const lists: LayerWire[][] = Array.from({ length: n }, () => []);
  if (!wire?.length || wire.length !== layers.length) return { lists, plan: wire?.length ? { placed: [], leftOut: layers.map((layer, index) => ({ index, layer, why: "the graph's layers changed while the figure was being made" })) } : null };
  const plan = planLayers(layers, view, datasets);
  for (const p of plan.placed) lists[p.panel]!.push({ ...wire[p.index]!, at: [...p.layer.at] } as LayerWire);
  return { lists, plan };
}

/** An imported page's request with the plot's layers on the panels they belong to (lib/layerPanels, `free`: the panels sit at the
 *  page's own positions, so only a results table has a panel). A statistics panel draws no layers: one placed there is left out. */
export function withPageLayers(
  spec: FigurePageSpec, layers: unknown, datasets: readonly Dataset[],
  panels: readonly { datasetId: string; yKeys: readonly number[]; row: number; col: number; stat?: unknown }[], free: boolean,
): { spec: FigurePageSpec; note: string | null } {
  const sane = sanitizeLayers(layers);
  const wire = layersWire(sane, datasets);
  if (!wire || spec.panels.length !== panels.length) return { spec, note: null };
  const view: ViewPanels = { kind: "grid", free, panels: panels.map((p) => ({ datasetId: p.datasetId, yKeys: p.stat ? [] : p.yKeys, row: p.row, col: p.col })) };
  const planned = planLayers(sane, view, datasets);
  const onStat = planned.placed.filter((p) => panels[p.panel]?.stat);
  const plan: LayerPlan = {
    placed: planned.placed.filter((p) => !panels[p.panel]?.stat),
    leftOut: [...planned.leftOut, ...onStat.map(({ index, layer }) => ({ index, layer, why: "a statistics panel draws no layers" }))],
  };
  // a page's panels sit at their own positions: the table stays in its panel, on the screen and in the file (never beside it)
  const lists = panelLayers(wire, sane, view, datasets).lists.map((l, i) => (panels[i]?.stat ? [] : l.map((w) => (w.kind === "table" ? { ...w, inside: true as const } : w))));
  const next = spec.panels.map((p, i) => {
    const own = lists[i] ?? [];
    return own.length ? { ...p, figure: { ...p.figure, overrides: { ...p.figure.overrides, layers: own } } } : p;
  });
  return { spec: { ...spec, panels: next }, note: leftOutNote(plan) };
}
