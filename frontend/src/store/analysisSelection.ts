import { create } from "zustand";

import type { AnalysisSelection, AnalysisSelectionSource } from "../lib/analysisSelection";
import { bindSelectionItems } from "../lib/analysisSelectionBind";
import { captureAnalysisSelection, updateAnalysisSelectionItem } from "../lib/analysisSelection";
import type { RowRange } from "../lib/rowRange";
import { plotRangeSelection } from "../lib/plotRangeSelection";
import type { RoiSector } from "../lib/roi";
import { selectionToSpec } from "../lib/selectionplot";
import { channelModelingType, isCategorical } from "../lib/modeling";
import { errKeysFromBindings } from "../lib/errorRoles";
import { applyRangePolicy, RANGE_TOOLS } from "./analysisRangeSeed";
import { useApp } from "./useApp";

interface AnalysisSelectionState {
  toolId: string | null;
  selection: AnalysisSelection | null;
  /** Row ranges a replaced selection held that the new one did not carry, by
   *  worksheet id: offered back ("Use it"), never applied silently. */
  offeredRanges: Record<string, RowRange>;
  /** The selections of tools that are open but not the owner. Each analysis keeps its OWN range
   *  (`range` / `rowRange` on its items) while another window takes the shared slot. `focusTool`
   *  swaps one back in; a tool's own hook reads it through `toolSelectionOf`. */
  parked: Record<string, AnalysisSelection>;
  setSelection: (toolId: string, selection: AnalysisSelection) => void;
  /** Patch one item of the owner's selection, or of `toolId`'s own (parked) one. */
  updateItem: (datasetId: string, patch: Parameters<typeof updateAnalysisSelectionItem>[2], toolId?: string) => void;
  /** The window `toolId` was clicked or typed in: its selection becomes the shared one. */
  focusTool: (toolId: string) => void;
  clear: () => void;
}

/** `toolId`'s selection whether it owns the shared slot or is parked behind another window. */
export const toolSelectionOf = (state: Pick<AnalysisSelectionState, "toolId" | "selection" | "parked">, toolId: string): AnalysisSelection | null =>
  state.toolId === toolId ? state.selection : state.parked[toolId] ?? null;

/** The parked set once `next` takes the slot: the old owner's selection goes in, `next`'s comes out. */
const parkFor = (state: Pick<AnalysisSelectionState, "toolId" | "selection" | "parked">, next: string): Record<string, AnalysisSelection> => {
  const { [next]: _taken, ...rest } = state.parked;
  return state.toolId && state.toolId !== next && state.selection ? { ...rest, [state.toolId]: state.selection } : rest;
};

const withoutKey = <T,>(ranges: Record<string, T>, key: string): Record<string, T> => {
  const { [key]: _gone, ...rest } = ranges;
  return rest;
};

/** The offers after `next` replaces the held selection: a range the old one
 *  held on a worksheet the new one has no range for (another tool opened over
 *  it) is offered; a worksheet the new one does carry a range for is not. */
function offerLostRanges(state: { selection: AnalysisSelection | null; offeredRanges: Record<string, RowRange> }, next: AnalysisSelection | null): Record<string, RowRange> {
  let out = state.offeredRanges;
  for (const item of state.selection?.items ?? []) {
    if (item.rowRange && item.rowRange.was === undefined && !next?.items.some((entry) => entry.datasetId === item.datasetId && entry.rowRange)) {
      out = { ...out, [item.datasetId]: item.rowRange };
    }
  }
  for (const item of next?.items ?? []) if (item.rowRange) out = withoutKey(out, item.datasetId);
  return out;
}

export const useAnalysisSelection = create<AnalysisSelectionState>((set) => ({
  toolId: null,
  selection: null,
  offeredRanges: {},
  parked: {},
  setSelection: (toolId, selection) => set((state) => ({ toolId, selection, offeredRanges: offerLostRanges(state, selection), parked: parkFor(state, toolId) })),
  updateItem: (datasetId, patch, toolId) => set((state) => {
    if (toolId && toolId !== state.toolId) {
      const own = state.parked[toolId];
      return own ? { parked: { ...state.parked, [toolId]: followFirst(updateAnalysisSelectionItem(own, datasetId, patch), datasetId, patch) } } : state;
    }
    return {
      selection: state.selection ? followFirst(updateAnalysisSelectionItem(state.selection, datasetId, patch), datasetId, patch) : null,
      // Setting or clearing a range is an answer to the offer.
      offeredRanges: "rowRange" in patch ? withoutKey(state.offeredRanges, datasetId) : state.offeredRanges,
    };
  }),
  focusTool: (toolId) => set((state) => {
    const own = state.parked[toolId];
    return state.toolId === toolId || !own ? state : { toolId, selection: own, parked: parkFor(state, toolId) };
  }),
  clear: () => set((state) => ({ toolId: null, selection: null, offeredRanges: offerLostRanges(state, null) })),
}));

/** `next` after a patch: when the FIRST worksheet's columns changed, the others follow them (lib/analysisSelectionBind). */
function followFirst(next: AnalysisSelection, datasetId: string, patch: Parameters<typeof updateAnalysisSelectionItem>[2]): AnalysisSelection {
  if (next.items[0]?.datasetId !== datasetId || !("yKeys" in patch || "xKey" in patch)) return next;
  return bindSelectionItems(next, useApp.getState().datasets, next.matchBy ?? "name");
}

function currentSector(): RoiSector | null {
  const state = useApp.getState();
  const sector = state.activeId ? state.mapSector[state.activeId] : undefined;
  if (!sector) return null;
  return {
    qMin: Math.min(sector.secMin, sector.secMax),
    qMax: Math.max(sector.secMin, sector.secMax),
    phiMin: Math.min(sector.phiMin, sector.phiMax),
    phiMax: Math.max(sector.phiMin, sector.phiMax),
  };
}

/** Snapshot the current app selection for a tool. This is session UI state,
 * not project state: opening/cancelling a workbench cannot dirty the project. */
export function seedAnalysisSelection(toolId: string, source: AnalysisSelectionSource, keepSameItems = false, quiet = false): AnalysisSelection {
  const state = useApp.getState();
  const range = plotRangeSelection({
    qfitRoi: state.qfitRoi,
    qfitRoiFor: state.qfitRoiFor,
    integral: state.integral,
    selection: state.selection,
    activeId: state.activeId,
    xKey: state.xKey,
    plottedX: () => {
      const dataset = state.datasets.find((entry) => entry.id === state.activeId);
      if (!dataset) return null;
      return state.xKey == null
        ? dataset.data.time
        : dataset.data.values.map((row) => row[state.xKey!]);
    },
  });
  const selection = captureAnalysisSelection({
    datasets: state.datasets,
    activeId: state.activeId,
    selectedIds: state.selectedIds,
    xKey: state.xKey,
    yKeys: state.yKeys,
    seriesOrder: state.seriesOrder,
    errKeys: state.errKeys,
    selection: state.selection,
    range,
    mapRoi: state.mapRoi,
    mapRuler: state.mapRuler,
    mapPolygon: state.mapPolygon,
    mapSector: currentSector(),
  }, source);
  // A re-seed that captured the SAME inputs only changes the source label: hand the tool back
  // its own items (same identity), so an effect keyed on the selected item does not re-run.
  const held = useAnalysisSelection.getState();
  const mine = toolSelectionOf(held, toolId);
  if (RANGE_TOOLS.has(toolId) && source === "tool-default") {
    const dropped = applyRangePolicy(selection, mine);
    if (dropped.length) state.setStatus("The X range was cleared: the plot's X column changed, so it no longer means the same values. Set it again on the new X.");
  }
  // A re-seed the plot drives (source "tool-default") must not silently drop a
  // row range the user set on this tool: carry it onto the same worksheet.
  // Explicit re-seeds (Refresh, Analysis Center, a worksheet handoff) start clean.
  if (source === "tool-default" && mine) {
    for (const item of selection.items) {
      const kept = mine.items.find((entry) => entry.datasetId === item.datasetId)?.rowRange;
      if (kept) item.rowRange = kept;
    }
  }
  if (keepSameItems && held.toolId === toolId && held.selection && JSON.stringify(held.selection.items) === JSON.stringify(selection.items)) {
    const same = held.selection.source === source ? held.selection : { ...held.selection, source };
    if (same !== held.selection) held.setSelection(toolId, same);
    return same;
  }
  // A window that is open but not the owner refreshes its own slot and leaves the shared one alone.
  if (quiet && held.toolId !== toolId && held.parked[toolId]) useAnalysisSelection.setState({ parked: { ...held.parked, [toolId]: selection } });
  else held.setSelection(toolId, selection);
  return selection;
}

/** The row range set on worksheet `datasetId` in the shared selection, whichever
 *  tool owns it (null = none). Read by the statistics tools, which consume no
 *  selection item of their own; `selection` defaults to the live one. */
export function rowRangeOn(datasetId: string, selection?: AnalysisSelection | null): RowRange | null {
  const used = selection === undefined ? worksheetSelection(useAnalysisSelection.getState()) : selection;
  return used?.items.find((item) => item.datasetId === datasetId)?.rowRange ?? null;
}

/** The selection that holds the WORKSHEET row range a tool without its own range reads: the shared slot when a
 *  tool without its own range owns it, else the first parked slot of one. A range tool's range (Peaks, Distribution...)
 *  is its own: which window is focused never changes what another tool reads. */
export function worksheetSelection(state: Pick<AnalysisSelectionState, "toolId" | "selection" | "parked">): AnalysisSelection | null {
  const id = worksheetOwner(state);
  return id === null ? null : toolSelectionOf(state, id);
}

/** The tool id whose slot `worksheetSelection` is (null when none). */
export function worksheetOwner(state: Pick<AnalysisSelectionState, "toolId" | "selection" | "parked">): string | null {
  if (state.toolId && !RANGE_TOOLS.has(state.toolId)) return state.toolId;
  return Object.keys(state.parked).find((id) => !RANGE_TOOLS.has(id)) ?? null;
}

/** Write `selection` as `toolId`'s own slot without taking the shared one from the focused window. */
export function putToolSelection(toolId: string, selection: AnalysisSelection): void {
  const state = useAnalysisSelection.getState();
  if (state.toolId === toolId || state.parked[toolId] === undefined) state.setSelection(toolId, selection);
  else useAnalysisSelection.setState({ parked: { ...state.parked, [toolId]: selection } });
}

export function selectionForTool(toolId: string): AnalysisSelection {
  return toolSelectionOf(useAnalysisSelection.getState(), toolId) ?? seedAnalysisSelection(toolId, "tool-default");
}

export function clearSelectionForTool(toolId: string): void {
  const state = useAnalysisSelection.getState();
  if (state.toolId === toolId) state.clear();
  else if (state.parked[toolId]) useAnalysisSelection.setState({ parked: withoutKey(state.parked, toolId) });
}

/** Latest item after an async boundary; unlike a captured hook value this
 * cannot apply an earlier worksheet's rows to newly resolved data. */
export function selectionItemForTool(toolId: string, datasetId: string) {
  return toolSelectionOf(useAnalysisSelection.getState(), toolId)?.items.find((item) => item.datasetId === datasetId);
}

/** Imperative dependencies for a batch run, read afresh after async edges. */
export function analysisBatchRuntime() {
  const state = useApp.getState();
  return {
    datasets: state.datasets,
    analysisResults: state.analysisResults,
    resolveDataset: state.resolveDataset,
    recordHistory: state.recordHistory,
    setStatus: state.setStatus,
  };
}

/** Worksheet column/row gesture -> the same contract used by plot and Library
 * launches. The Analysis Center adopts this seed for whichever tool is chosen. */
export function seedWorksheetAnalysisSelection(
  datasetId: string, columns: readonly number[], rows: readonly number[], rowRange: RowRange | null = null, toolId = "analysis-center",
): AnalysisSelection | null {
  const state = useApp.getState();
  const dataset = state.datasets.find((entry) => entry.id === datasetId);
  if (!dataset) return null;
  const factorKeys = [...new Set(columns)].filter((column) =>
    column >= 0 && isCategorical(channelModelingType(dataset, column)));
  const plotColumns = columns.filter((column) => !factorKeys.includes(column));
  const spec = selectionToSpec(dataset.data, dataset.id, plotColumns);
  const selection = captureAnalysisSelection({
    datasets: state.datasets,
    activeId: dataset.id,
    selectedIds: [dataset.id],
    xKey: spec?.zones.x?.channel ?? null,
    yKeys: spec?.zones.y.map((field) => field.channel) ?? null,
    seriesOrder: null,
    errKeys: errKeysFromBindings(dataset.errorRoles ?? []),
    selection: rows.length ? { datasetId, rows } : null,
    range: null,
  }, "worksheet");
  if (selection.items[0]) selection.items[0] = { ...selection.items[0], factorKeys, ...(rowRange ? { rowRange } : {}) };
  useAnalysisSelection.getState().setSelection(toolId, selection);
  return selection;
}
