// Everything OUTSIDE a dataset that names one of its columns by index, remapped
// after `removedCol` disappears from dataset `id` (or, as a `ColumnShift`
// insertion, appears in it — a derived sheet whose source gained a column): its bound plot windows, its
// saved editable figures, its live legacy FigureDocs, saved Graph Builder specs,
// and the live view when it is the active dataset. (`graphBuilderSeed` is
// consumed on the open it is set with, so no removal can land in between.)
// Extracted from `removeFormula` (store/computedColumns.ts) so the derived-sheet
// recalc (store/recalcDatasets.ts) — whose columns shift when its SOURCE loses
// one — applies the SAME remap instead of leaving every reference stale. The
// dataset's OWN fields (`remapDatasetChannels`, formulas) stay with each caller.
// It also covers OTHER datasets' formulas that read this one through
// `sheet("Name", L)` (lib/sheetRefs.ts) and live graphs' curves that read it
// (lib/channelRemap's remapLinkedCurveSources) — returned as a `datasets` override —
// and graph layers' inset curves that read it (lib/graphLayerRemap.ts).

import {
  type ColumnShift,
  remapChannel,
  remapFigureBindings,
  remapFigureViewChannels,
  remapLinkedCurveSources,
  remapViewChannels,
  remapWindowViews,
} from "../lib/channelRemap";
import { remapLegacyFigureConfig, remapPlotSpecRefs } from "../lib/channelRemapDocs";
import { noteColumnShift } from "../lib/columnLineage";
import { formulaExtension } from "../lib/formulaExt";
import { layerSourcesPatch } from "../lib/graphLayerRemap";
import { remapNamedRangeColumns } from "../lib/namedRanges";
import { remapPanelViews } from "../lib/styleChannelRemap";
import type { Dataset } from "../lib/types";
import { recomputeFormulaData } from "./computedColumns";
import { remapExportStyle } from "../lib/styleChannelRemap";
import type { AppState } from "./useApp";
import { plotWindowView, syncDatasetWindowDocuments, syncPlotWindow } from "./windowDocuments";

export function columnRemovalRefsPatch(
  s: AppState,
  id: string,
  removedCol: ColumnShift,
  datasets: readonly Dataset[],
): Partial<AppState> {
  // Other worksheets' formulas that READ this one (`sheet("Name", L)`): the
  // letter follows its column, and a reference to the removed column itself
  // becomes an explicit error — evaluated against `datasets` (this update's
  // result), not the store's pre-update state.
  const ext = formulaExtension();
  const shifted = ext?.shiftSheetRefs(datasets, id, removedCol);
  const readers = new Set(shifted?.changed);
  const reread =
    ext && shifted && readers.size
      ? ext.withSheetDatasets(shifted.datasets, () => shifted.datasets.map((d) => (readers.has(d.id) ? recomputeFormulaData(d) : d)))
      : null;
  // Live graphs' curves that read this dataset follow their columns (lib/linkedCurves.ts).
  const override = remapLinkedCurveSources(reread ?? datasets, id, removedCol) ?? reread;
  const namedRanges = remapNamedRangeColumns(s.namedRanges, id, removedCol);
  // The formulas reading a block whose columns moved are re-evaluated against the new columns, in this same update.
  const held = override ?? (datasets as Dataset[]);
  const moved = namedRanges !== s.namedRanges && ext ? ext.refreshRangeReaders(held, namedRanges) : held;
  const refreshed = moved === held ? override : moved;
  // Picks held outside the store (workshops, the map view) follow this same shift (lib/columnLineage.ts).
  const labelsIn = (list: readonly Dataset[]) => list.find((d) => d.id === id)?.data.labels;
  noteColumnShift(labelsIn(s.datasets), labelsIn(refreshed ?? datasets), removedCol);
  const patch: Partial<AppState> = {
    ...(refreshed ? { datasets: refreshed } : {}),
    // A named range's block columns follow their columns (lib/namedRanges.ts); the same array when none is on this sheet.
    ...(namedRanges !== s.namedRanges ? { namedRanges } : {}),
    plotWindows: syncDatasetWindowDocuments(
      remapWindowViews(s.plotWindows, id, removedCol),
      id,
      datasets.find((d) => d.id === id)?.errorRoles,
    ),
    // Finding 2 (independent review, round 2): a SAVED editable figure is
    // neither the live view nor a bound plotWindows entry -- it needs its own
    // remap of the same channel-indexed bindings. Task 3
    // (SILENT_STATE_CORRUPTION_PLAN): its `plot.view` carries its own copy of
    // seriesOrder/hiddenChannels/seriesStyles/seriesLabels -- remap those too.
    editableFigures: s.editableFigures.map((doc) =>
      doc.bindings.datasetId === id
        ? {
            ...doc,
            bindings: remapFigureBindings(doc.bindings, removedCol),
            plot: { ...doc.plot, view: remapFigureViewChannels(doc.plot.view, removedCol) },
            ...(doc.publication?.seriesStyles
              ? { publication: { ...doc.publication, seriesStyles: doc.publication.seriesStyles.map((x) => remapExportStyle(x, (c) => remapChannel(c, removedCol))) } }
              : {}),
          }
        : doc,
    ),
    // A LIVE legacy doc re-renders from current data; a frozen one carries its own snapshot.
    figureDocs: s.figureDocs.map((f) =>
      f.live && f.datasetId === id ? { ...f, config: remapLegacyFigureConfig(f.config, removedCol) } : f,
    ),
    savedPlotSpecs: s.savedPlotSpecs.map((p) => ({ ...p, spec: remapPlotSpecRefs(p.spec, id, removedCol) })),
    ...(s.activeId === id
      ? {
          ...remapViewChannels(s, removedCol),
          // Finding 3 (independent review, round 2): `composition` is an
          // EPHEMERAL render cache that `useEffectiveComposition` prefers over
          // the durable `facetKey` binding -- left alone, its pre-removal facet
          // panels keep rendering. Nulling it is NOT "drop the facet": that
          // hook is `rawComposition ?? facetCompositionFromBinding(active,
          // facetKey, xKey, yKeys)`, so the grid re-derives from the corrected
          // `facetKey` on the next render (and when `facetKey` WAS the removed
          // column, `remapViewChannels` already nulled it, ending the facet).
          composition: null,
        }
      : {}),
  };
  // An imported page's per-panel curve overrides (`PlotView.panelViews`): those of the panels drawn from this sheet follow its columns, in the live
  // view, every window's saved view and every saved figure's (a page spans sheets, so the window's own sheet does not decide).
  const move = (c: number): number | null => remapChannel(c, removedCol);
  const views = remapPanelViews(s.panelViews, id, move);
  if (views !== s.panelViews) patch.panelViews = views;
  patch.plotWindows = patch.plotWindows!.map((w) => {
    if (w.kind !== "plot" || w.id === s.focusedWindowId) return w; // the focused window's view is the live one above
    const v = plotWindowView(w);
    const next = remapPanelViews(v.panelViews, id, move);
    return next === v.panelViews ? w : syncPlotWindow(w, { ...v, panelViews: next });
  });
  patch.editableFigures = patch.editableFigures!.map((d) => {
    const held = d.plot.view.panelViews;
    const next = remapPanelViews(held, id, move);
    return next === held ? d : { ...d, plot: { ...d.plot, view: { ...d.plot.view, panelViews: next } } };
  });
  // Graph layers' inset curves reading this dataset (ANY plot's, lib/graphLayerRemap.ts).
  return {
    ...patch,
    ...layerSourcesPatch(
      { layers: s.layers, plotWindows: patch.plotWindows!, editableFigures: patch.editableFigures! },
      id,
      (c) => (c < 0 ? c : (remapChannel(c, removedCol) ?? -1)),
      { view: plotWindowView, sync: (w, v) => syncPlotWindow(w, v) },
    ),
  };
}
