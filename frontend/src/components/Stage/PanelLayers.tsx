// The plot's graph layers on a multi-panel view (stacked channels, an x-break row, a facet grid, an imported page's grid):
// each layer on the panel it belongs to, and a note naming every one the view leaves out (lib/layerPanels decides, the same plan
// the export reads, lib/layerPanelsSpec). A results table keeps the single plot's rules on its panel: an app-placed one finds a clear
// spot, else stands beside the panel (the stage's panels narrow together, shell.css / panelHostStyle), clear of the panel's legend; a
// table the user placed keeps its place in its panel. An inset or image was re-expressed in its panel, so it cannot be dragged here
// (it would write the panel's fractions to the plot's layer): properties open from its double-click as ever. Lazy: mounted only when the
// plot has layers, notes, shapes or shaded regions.

import { useEffect, useMemo, useRef, type RefObject } from "react";
import type uPlot from "uplot";

import { breakPanelsOf, facetPanelsOf, spatialPanelsOf, type Composition } from "../../lib/composition";
import { sanitizeLayers, type GraphLayer } from "../../lib/graphLayers";
import { leftOutNote, planLayers, type ViewPanels } from "../../lib/layerPanels";
import { effectiveChannels } from "../../lib/plotdata";
import { useStableByValue } from "../../lib/useStableValue";
import { useActiveDataset, useApp } from "../../store/useApp";
import GraphLayerBox from "./GraphLayerBox";

/** A ref-like read of panel `i`'s uPlot (the panels are rebuilt, the instance is read fresh each frame). */
const panelRef = (plots: { current: RefObject<uPlot[]> }, i: number): RefObject<uPlot | null> => ({
  get current() { return plots.current.current[i] ?? null; },
  set current(_v: uPlot | null) { /* read-only */ },
}) as RefObject<uPlot | null>;

/** What the layers need to know of the view: its panels, and which of them have a uPlot (a statistics panel has none). */
export function usePanelView(composition: Composition | null, facetCount: number | undefined): { view: ViewPanels | null; plotOf: (panel: number) => number } {
  const active = useActiveDataset();
  const datasets = useApp((s) => s.datasets);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const order = useApp((s) => s.seriesOrder);
  const hidden = useApp((s) => s.hiddenChannels);
  const stack = useApp((s) => s.stackMode);
  const roles = active?.channelRoles;
  const spatial = spatialPanelsOf(composition);
  const breakPanels = breakPanelsOf(composition);
  const brk = breakPanels?.length ?? 0;
  const breakSpansOf = breakPanels?.map((p) => p.xRange[1] - p.xRange[0]);
  const fct = facetPanelsOf(composition)?.length ?? 0;
  // The view is rebuilt on every render and held by VALUE: every input it is made from is in it (a channel role or a
  // deleted column changes a stack's channels without changing any store field named here).
  const built = useStableByValue(((): { view: ViewPanels | null; slots: number[] | null } => {
    if (spatial) {
      const live = spatial.filter((p) => datasets.some((d) => d.id === p.datasetId));
      let n = 0;
      const slots = live.map((p) => (p.stat ? -1 : n++));
      return {
        view: { kind: "grid", panels: live.map((p) => ({ datasetId: p.datasetId, yKeys: p.yKeys, row: p.row, col: p.col })), free: live.some((p) => !!p.pageRect) },
        slots,
      };
    }
    if (brk) return { view: { kind: "break", count: brk, spans: breakSpansOf! }, slots: null };
    if (fct || facetCount) return { view: { kind: "facet", count: facetCount ?? fct }, slots: null };
    if (stack && active) {
      const channels = effectiveChannels(active.data, yKeys, xKey, roles, order).filter((c) => !hidden.includes(c));
      return { view: { kind: "stack", datasetId: active.id, channels }, slots: null };
    }
    return { view: null, slots: null };
  })(), (b) => JSON.stringify(b));
  return useMemo(() => ({ view: built.view, plotOf: (i: number) => (built.slots ? (built.slots[i] ?? -1) : i) }), [built]);
}

export default function PanelLayers({ plots, composition, facetCount, onNote }: {
  /** The stage's panels (the hook's ref: read fresh, they are rebuilt with the panels). */
  plots: RefObject<uPlot[]>;
  composition: Composition | null;
  /** A facet grid split by a group has its own panel count. */
  facetCount?: number;
  /** The note (or null) naming what the view leaves out: the stage reserves the strip under its panels while there is one. */
  onNote: (note: string | null) => void;
}) {
  const live = useApp((s) => s.layers);
  const notes = useApp((s) => s.annotations.length);
  const shapes = useApp((s) => s.shapes.length);
  const shades = useApp((s) => s.regionShades.length);
  const datasets = useApp((s) => s.datasets);
  const bg = useApp((s) => s.plotWindows.find((w) => w.id === s.focusedWindowId)?.bg);
  const layers = useMemo(() => sanitizeLayers(live), [live]);
  const { view, plotOf } = usePanelView(composition, facetCount);
  const plan = useMemo(() => {
    const p = view ? planLayers(layers, view, datasets) : { placed: [], leftOut: [] };
    // A panel with no plot (a statistics panel) draws no layer.
    const onPlot = p.placed.filter((x) => plotOf(x.panel) >= 0);
    return {
      placed: onPlot,
      leftOut: [...p.leftOut, ...p.placed.filter((x) => plotOf(x.panel) < 0).map(({ index, layer }) => ({ index, layer, why: "a statistics panel draws no layers" }))],
    };
  }, [layers, view, plotOf, datasets]);
  const note = useMemo(
    () => (view ? leftOutNote(plan, [[notes, "note"], [shapes, "shape"], [shades, "shaded region"]]) : null),
    [view, plan, notes, shapes, shades],
  );
  useEffect(() => onNote(note), [note, onNote]);
  useEffect(() => () => onNote(null), [onNote]);
  const latest = useRef(plots);
  latest.current = plots;
  const refs = useMemo(() => new Map<number, RefObject<uPlot | null>>(), []);
  const refFor = (panel: number) => {
    const slot = plotOf(panel);
    let r = refs.get(slot);
    if (!r) refs.set(slot, (r = panelRef(latest, slot)));
    return r;
  };
  // Every panel decides its own tables (beside it, and clear of its legend); the panels narrow together by the widest room asked. A page
  // grid never stands a table beside a panel: its export keeps it inside (`inside` on the wire), as this does.
  const byPanel = useMemo(() => {
    const m = new Map<number, GraphLayer[]>();
    for (const p of plan.placed) m.set(p.panel, [...(m.get(p.panel) ?? []), p.layer]);
    return m;
  }, [plan]);
  const row = view?.kind === "break" || view?.kind === "stack";
  return (
    <>
      {plan.placed.map((p) => (
        <GraphLayerBox
          key={p.layer.id}
          layer={p.layer}
          layers={byPanel.get(p.panel) ?? []}
          datasets={datasets}
          plotRef={refFor(p.panel)}
          bg={bg}
          inPanel={{ row, beside: view?.kind !== "grid", locked: p.layer.kind !== "table" }}
        />
      ))}
      {note ? (
        <div className="qzk-rowchip qzk-rowchip-alt" style={{ right: "auto", maxWidth: "calc(100% - 16px)" }}>
          <div className="qzk-glass qzk-result-chip" role="status" data-testid="layers-not-drawn" title={note} style={{ minWidth: 0, maxWidth: "100%" }}>
            <span className="v" style={{ whiteSpace: "normal", lineHeight: 1.25, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{note}</span>
          </div>
        </div>
      ) : null}
    </>
  );
}
