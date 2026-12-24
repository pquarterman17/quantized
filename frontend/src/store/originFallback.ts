// Origin graph recovery fallbacks (#50): exact source worksheet focus and
// Graph Builder seeding. Composed into useApp to keep the root store bounded.

import {
  previewOriginSourceMapping,
  resolveOriginFigureSources,
  resolveOriginSourceManually,
} from "../lib/originSources";
import { figureLayerFamily, otherHalf } from "../lib/originFigures";
import { plural } from "../lib/plural";
import { ORIGIN_OVERLAY_VERSION } from "../lib/originOverlay";
import { pairColumns } from "../lib/originPanelPairs";
import type { PlotSpec } from "../lib/plotspec";
import { seedDesignatedErrorZones } from "../lib/plotspecDesignatedErrors";
import type { AppState } from "./useApp";
import { toast } from "./toasts";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export interface OriginWorksheetSeed {
  datasetId: string;
  columns: number[];
}

export interface OriginFallbackSlice {
  originWorksheetSeed: OriginWorksheetSeed | null;
  clearOriginWorksheetSeed: () => void;
  openOriginFigureSource: (
    figureId: string,
    datasetId?: string,
    opts?: { manual?: boolean },
  ) => Promise<boolean>;
  remakeOriginFigure: (figureId: string, datasetId?: string) => Promise<boolean>;
}

export async function commitOriginSourceMapping(
  set: SliceSet, get: SliceGet, book: string, datasetId: string, entryIds: string[],
): Promise<boolean> {
  const uniqueIds = [...new Set(entryIds)];
  const state = get();
  const dataset = state.datasets.find((item) => item.id === datasetId);
  const entries = uniqueIds.map((id) => state.originFigures.find((item) => item.id === id));
  if (!dataset || entries.some((entry) => !entry)) return false;
  const targets = entries.filter((entry): entry is NonNullable<typeof entry> => entry != null);
  const importIds = new Set(targets[0]?.siblingIds ?? []);
  const currentScope = state.originFigures.filter((entry) =>
    entry.siblingIds.some((id) => importIds.has(id))
      && entry.figure.curves?.some((curve) => curve.book === book),
  );
  const preview = previewOriginSourceMapping(currentScope, dataset, book);
  if (!preview.canApply || preview.entryIds.length !== uniqueIds.length
    || uniqueIds.some((id) => !preview.entryIds.includes(id))) {
    toast("Origin source mapping changed before it could be applied; review the scope again", "danger");
    return false;
  }
  if (targets.every((entry) => entry.sourceOverrides?.[book] === datasetId)) return true;
  get().recordHistory("resolve Origin source");
  const selected = new Set(uniqueIds);
  set((s) => ({
    originFigures: s.originFigures.map((entry) => selected.has(entry.id)
      ? { ...entry, sourceOverrides: { ...entry.sourceOverrides, [book]: datasetId } }
      : entry),
    status: `mapped Origin source ${book || "unknown"} to ${dataset.name} for ${uniqueIds.length} layer${plural(uniqueIds.length)}`,
  }));
  return true;
}

export async function clearOriginSourceMapping(
  set: SliceSet, get: SliceGet, book: string, entryIds: string[],
): Promise<boolean> {
  const selected = new Set(entryIds);
  const affected = get().originFigures.filter(
    (entry) => selected.has(entry.id) && entry.sourceOverrides?.[book],
  );
  if (affected.length === 0) return false;
  get().recordHistory("clear Origin source mapping");
  set((s) => ({
    originFigures: s.originFigures.map((entry) => {
      if (!selected.has(entry.id) || !entry.sourceOverrides?.[book]) return entry;
      const sourceOverrides = { ...entry.sourceOverrides };
      delete sourceOverrides[book];
      return { ...entry, sourceOverrides: Object.keys(sourceOverrides).length ? sourceOverrides : undefined };
    }),
    status: `cleared Origin source mapping for ${book || "unknown"}`,
  }));
  return true;
}

export function createOriginFallbackSlice(set: SliceSet, get: SliceGet): OriginFallbackSlice {
  return {
    originWorksheetSeed: null,
    clearOriginWorksheetSeed: () => set({ originWorksheetSeed: null }),
    openOriginFigureSource: async (figureId, requestedId, opts) => {
      const entry = get().originFigures.find((item) => item.id === figureId);
      if (!entry) return false;
      const resolution = resolveOriginFigureSources(entry, get().originFigures, get().datasets);
      const manuallySelected = requestedId
        ? get().datasets.find((ds) => ds.id === requestedId && entry.siblingIds.includes(ds.id))
        : undefined;
      let source = opts?.manual && manuallySelected
        ? resolveOriginSourceManually(entry, get().originFigures, manuallySelected) ?? undefined
        : requestedId
        ? resolution.sources.find((item) => item.datasetId === requestedId)
        : resolution.sources[0];
      if (!source && manuallySelected && entry.siblingIds.includes(manuallySelected.id)) {
        source = resolveOriginSourceManually(entry, get().originFigures, manuallySelected) ?? undefined;
      }
      if (!source) {
        toast(`No decoded source columns; Origin hint: ${entry.figure.source_hint || "unknown"}`, "info");
        return false;
      }
      try {
        await get().resolveDatasets([source.datasetId]);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "source book fetch failed";
        toast(`Couldn't open Origin source workbook — ${message}`, "danger");
        return false;
      }
      set({
        worksheetId: source.datasetId,
        stageTab: "worksheet",
        originWorksheetSeed: { datasetId: source.datasetId, columns: source.columns },
        status: `opened ${source.book}; selected ${source.columns.length} bound column${plural(source.columns.length)}`,
      });
      return true;
    },
    remakeOriginFigure: async (figureId, requestedId) => {
      const entry = get().originFigures.find((item) => item.id === figureId);
      if (!entry) return false;
      const resolution = resolveOriginFigureSources(entry, get().originFigures, get().datasets);
      // PlotSpec v1 edits one layer at a time. Resolve the whole graph family
      // above for lazy preflight/diagnostics, but seed the clicked layer's
      // curves; applyOriginFigure keeps the recovered multi-panel state live.
      const manuallySelected = requestedId
        ? get().datasets.find((ds) => ds.id === requestedId && entry.siblingIds.includes(ds.id))
        : undefined;
      const half = otherHalf(entry, get().originFigures);
      const layer = half ? [entry, half] : [entry]; // a split layer is one
      const manualSource = manuallySelected
        ? resolveOriginSourceManually(entry, [entry], manuallySelected, { requireFinite: true })
        : null;
      const layerResolution = manualSource
        ? { sources: [manualSource], unresolved: [] }
        : resolveOriginFigureSources(entry, layer, get().datasets);
      if (layerResolution.sources.length === 0) {
        toast(`No decoded curve bindings; use the raw Origin hint ${entry.figure.source_hint || "unknown"}`, "info");
        return false;
      }
      try {
        await get().resolveDatasets(
          (manualSource ? [manualSource] : resolution.sources).map((source) => source.datasetId),
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "source book fetch failed";
        toast(`Couldn't seed Graph Builder — ${message}`, "danger");
        return false;
      }

      // Apply the decoded figure first. This restores the recovered axes,
      // titles, styles, legend, annotations, regions, and layer state behind
      // the builder; the seed below supplies its editable channel wells.
      // Every lazy source is already resolved, so this is synchronous.
      if (!manualSource) get().applyOriginFigure(figureId);
      else get().setActive(manualSource.datasetId);

      let datasetId: string;
      let yColumns: number[];
      let xColumn: number | null;
      // applyOriginFigure materializes a provenance-stamped overlay whenever
      // one editable plot needs more than one X block: cross-book curves OR a
      // single Origin worksheet laid out X,Y,X,Y,... . Prefer that overlay
      // regardless of source-book count. Falling through to sources[0] for a
      // one-book multi-X figure would collapse every Y back onto xColumns[0]
      // and recreate the hysteresis corruption fixed by PR #38.
      const familyIds = new Set(figureLayerFamily(entry, get().originFigures).map((member) => member.id));
      const overlayDataset = manualSource ? undefined : get().datasets.find((ds) => {
        const metadata = ds.data.metadata ?? {};
        const sourceId = String(metadata.origin_overlay_source ?? "");
        const refreshedBy = metadata.origin_overlay_entry;
        const matchesLayer = refreshedBy === entry.id
          // Backward compatibility for overlays saved before the layer stamp:
          // their source was the clicked layer, not the canonical family id.
          || (refreshedBy == null && sourceId === entry.id)
          || metadata.origin_overlay_right === entry.id; // the upper layer of a pair on one overlay (F-1545)
        return matchesLayer && familyIds.has(sourceId)
          && metadata.origin_overlay_version === ORIGIN_OVERLAY_VERSION;
      });
      if (overlayDataset) {
        datasetId = overlayDataset.id;
        const mine = layer.map((member) => pairColumns(overlayDataset.data, member.id));
        yColumns = overlayDataset.data.labels.map((_, index) => index).filter((index) => mine.some((own) => own?.(index) ?? true));
        xColumn = null;
      } else if (layerResolution.sources.length === 1) {
        const source = layerResolution.sources[0];
        datasetId = source.datasetId;
        yColumns = source.yColumns;
        const sourceX = source.xColumns[0] ?? -1;
        // Graph Builder's empty X well means the dataset's pinned time/X
        // column; value-channel X columns use an explicit non-negative ref.
        xColumn = sourceX < 0 ? null : sourceX;
      } else {
        toast("Origin remake could not resolve every decoded curve", "info");
        return false;
      }
      const spec: PlotSpec = {
        version: 1,
        zones: {
          x: xColumn === null ? null : { datasetId, channel: xColumn },
          y: yColumns.map((channel) => ({ datasetId, channel })),
          group: null,
          facet: null,
          yErr: [],
          xErr: null,
        },
        mark: entry.figure.curves?.some(
          (curve) => curve.style === "line" || curve.style === "line_symbol",
        ) ? "line" : "scatter",
      };
      // A Y-error curve/column binds as its Y's error bars, never a Y series.
      const seedDs = get().datasets.find((d) => d.id === datasetId);
      get().openGraphBuilderSeeded(seedDs ? seedDesignatedErrorZones(spec, seedDs) : spec);
      set({ status: `opened ${entry.figure.name || "Origin graph"} layer ${entry.figure.layer ?? 1} in Graph Builder${manualSource ? ` using manually chosen ${manualSource.book}` : resolution.unresolved.length ? `; ${resolution.unresolved.length} binding${plural(resolution.unresolved.length)} unresolved` : ""}` });
      return true;
    },
  };
}
