// The subset range of one analysis, as its range section drives it. The range lives
// on the tool's analysis-selection item (`range`: X values, `rowRange`: source rows),
// the one place the tool and every replay read it from (a tool reads its rows through
// resolveAnalysisInputs / analysisSelectionData, so excluded rows stay excluded).
// This hook only edits it, on a user action:
//   * typed From / To (X values or worksheet rows);
//   * a drag across the main plot (the plot's region rubber-band, armed through
//     lib/regionPickOwner), which fills the X boxes;
//   * "Use visible range", and the pre-picked ranges the plot holds (Live-fit
//     band, ∫ region, selected rows), each OFFERED, never applied on its own.
// The zoom never sets anything. The two ends are drawn on the main plot as edge lines
// while the tool is the focused window (store/rangeEdges; screen only). Each tool has
// its own range (`toolId`): a range set in Peaks stays with Peaks. It lasts only while
// the tool is open (the tool clears its slot on close); a saved result records it.

import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";

import type { AnalysisRangeSelection, AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { fitRangeShapeRefusal, fitRangeText } from "../../../lib/analysisRangeRule";
import { rowRangeLabel } from "../../../lib/rowRange";
import { fullPlottedX } from "../../../lib/fitselectionActions";
import { plotRangeSelection, type PlotRangeInputs } from "../../../lib/plotRangeSelection";
import { armRegionPick, regionPickOwner, releaseRegionPick } from "../../../lib/regionPickOwner";
import type { Dataset } from "../../../lib/types";
import { rowRangeOn, toolSelectionOf, useAnalysisSelection, worksheetSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useRangeDrag } from "../../../store/rangeDragLive";
import { withLiveRange } from "../../../store/withLiveRange";
import { finiteExtent, zoomedRange } from "../curvefit/fitRange";
import { focusRangeTool, releaseRangeTool, setRangeEdges } from "./rangeEdgeLines";
import { writeRangeX } from "../../../store/rangeXWrite";

const SOURCE_LABEL: Record<AnalysisRangeSelection["source"], string> = {
  manual: "template",
  typed: "typed",
  dragged: "dragged",
  "visible x range": "visible range",
  "gadget region": "Live-fit band",
  "integration region": "∫ region",
  "selected rows": "selected rows",
};

export interface RangeOffer {
  label: string;
  apply: () => void;
}

export interface RangeOptions {
  /** The words of the header and the refusals ("Fit range", "Peak range"). */
  noun?: string;
  /** A tool with no X role (a column's distribution, a t-test): rows only, no X offers. */
  rowsOnly?: boolean;
  /** The plot's X is not the column the tool reads (the section's `dragDisabled`): draw no edge lines for it. */
  edgesOff?: boolean;
}

export function useAnalysisRange(toolId: string, active: Dataset | null, { noun = "Range", rowsOnly = false, edgesOff = false }: RangeOptions = {}) {
  const activeId = useApp((s) => s.activeId);
  const xLim = useApp((s) => s.xLim);
  const xKey = useApp((s) => s.xKey);
  const plotTool = useApp((s) => s.plotTool);
  const setPlotTool = useApp((s) => s.setPlotTool);
  const regionPicked = useApp((s) => s.regionPicked);
  const setRegionPicked = useApp((s) => s.setRegionPicked);
  const qfitRoi = useApp((s) => s.qfitRoi);
  const qfitRoiFor = useApp((s) => s.qfitRoiFor);
  const integral = useApp((s) => s.integral);
  const picked = useApp((s) => s.selection);
  const selection = useAnalysisSelection((s) => toolSelectionOf(s, toolId));
  const updateItem = useAnalysisSelection((s) => s.updateItem);
  // The worksheet's "Use as row range" (held by the Analysis Center): offered, never applied on its own.
  const sheetRows = useAnalysisSelection((s) => (active ? rowRangeOn(active.id, worksheetSelection(s)) : null));
  const [armed, setArmed] = useState<{ back: typeof plotTool } | null>(null);

  const id = active?.id ?? null;
  const item: AnalysisSelectionItem | null = id ? selection?.items.find((entry) => entry.datasetId === id) ?? null : null;
  const items = selection?.items.length ?? 0;
  const range = item?.range ?? null;
  const rowRange = item?.rowRange ?? null;
  const set = useCallback((patch: Partial<Omit<AnalysisSelectionItem, "datasetId">>) => {
    if (id) updateItem(id, patch, toolId);
  }, [id, updateItem, toolId]);

  // A drag armed HERE lands as the X range (Baseline arms the same tool: only our own pick is taken).
  useEffect(() => {
    if (!armed) return;
    if (regionPicked && id && regionPickOwner() === toolId) {
      const [a, b] = regionPicked.x;
      writeRangeX(toolId, id, Math.min(a, b), Math.max(a, b), "dragged");
      releaseRegionPick(toolId, regionPicked);
      setRegionPicked(null);
      setArmed(null);
      setPlotTool(armed.back);
    } else if (plotTool !== "region") {
      releaseRegionPick(toolId);
      setArmed(null);
    }
  }, [armed, regionPicked, plotTool, id, toolId, setRegionPicked, setPlotTool]);
  // Closed while armed: nobody is left to take the drag, so the plot leaves the region tool with the window.
  const leaveRegionTool = useEffectEvent(() => {
    if (regionPickOwner() === toolId && plotTool === "region") setPlotTool("zoom");
  });
  useEffect(() => () => {
    leaveRegionTool();
    releaseRegionPick(toolId);
  }, [toolId]);

  // The data's X extent once per dataset / column, not on every zoom frame.
  const extent = useMemo(() => (active ? finiteExtent(fullPlottedX(active.data, xKey)) : null), [active, xKey]);
  const visible = !rowsOnly && active && active.id === activeId ? zoomedRange(xLim, extent) : null;

  const offers = useMemo<RangeOffer[]>(() => {
    if (!active || !item) return [];
    const out: RangeOffer[] = [];
    const base: PlotRangeInputs = { qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, activeId, xKey, plottedX: () => fullPlottedX(active.data, xKey) };
    const one = (label: string, from: Partial<PlotRangeInputs>, rowIds?: number[]) => {
      const r = plotRangeSelection({ ...base, ...from });
      if (r && !(range && range.lo === r.lo && range.hi === r.hi)) {
        out.push({ label, apply: () => set({ range: { lo: r.lo, hi: r.hi, source: r.source }, rowRange: null, ...(rowIds ? { rowIds } : {}) }) });
      }
    };
    if (!rowsOnly) {
      one("Use the Live-fit band", { qfitRoi, qfitRoiFor });
      one("Use the ∫ region", { integral });
    }
    if (picked && picked.datasetId === active.id && picked.rows.length > 0) {
      const rows = [...new Set(picked.rows)].filter((row) => row >= 0 && row < active.data.time.length).sort((a, b) => a - b);
      const label = `Use the ${rows.length} selected row${rows.length === 1 ? "" : "s"}`;
      // No X role: the rows themselves are the pick, never an X span.
      if (rowsOnly) out.push({ label, apply: () => set({ rowIds: rows, range: null, rowRange: null }) });
      else one(label, { selection: picked }, rows);
    }
    if (sheetRows && sheetRows.was === undefined && sheetRows.refused === undefined && !(rowRange && rowRange.from === sheetRows.from && rowRange.to === sheetRows.to)) {
      out.push({ label: `Use the worksheet row range (${rowRangeLabel(sheetRows)})`, apply: () => set({ rowRange: { from: sheetRows.from, to: sheetRows.to }, range: null }) });
    }
    return out;
  }, [active, item, range, rowRange, sheetRows, activeId, xKey, qfitRoi, qfitRoiFor, integral, picked, rowsOnly, set]);

  // The edge lines: the range's ends in X (a row range: the X span of its rows).
  // An X range's edges drag; a row range's span (`fromRows`) has no X position of its own and does not.
  const ends = useMemo<{ at: [number, number]; fromRows: boolean } | null>(() => {
    if (!active || !item || rowsOnly || edgesOff) return null;
    if (range && range.lo < range.hi) return { at: [range.lo, range.hi], fromRows: false };
    if (rowRange && rowRange.was === undefined && rowRange.refused === undefined && rowRange.from <= rowRange.to) {
      const x = fullPlottedX(active.data, item.xKey ?? xKey).slice(rowRange.from, rowRange.to + 1);
      const span = finiteExtent(x);
      return span && { at: span, fromRows: true };
    }
    return null;
  }, [active, item, range, rowRange, xKey, rowsOnly, edgesOff]);
  const edgeLo = ends?.at[0];
  const edgeHi = ends?.at[1];
  const fromRows = !!ends?.fromRows;
  useEffect(() => {
    setRangeEdges(toolId, id ?? "", id && edgeLo !== undefined && edgeHi !== undefined ? [edgeLo, edgeHi] : null, noun, fromRows);
  }, [toolId, id, edgeLo, edgeHi, fromRows, noun]);
  useEffect(() => () => releaseRangeTool(toolId), [toolId]);

  // While a range handle is dragged on the plot the title follows it (the range itself is written on release).
  const live = useRangeDrag((s) => (s.live?.toolId === toolId ? s.live : null));
  const text = fitRangeText(item && withLiveRange(item, live));
  const how = range && !rowRange ? ` (${SOURCE_LABEL[range.source]})` : "";
  const picks = item?.rowIds ? `${item.rowIds.length} selected row${item.rowIds.length === 1 ? "" : "s"}` : null;
  const label = `${noun}: ${[text ? `${text}${how}` : null, picks].filter(Boolean).join(" · ") || "all data"}`;
  const problem = item && active ? fitRangeShapeRefusal(item, active.data.time.length, noun.toLowerCase()) : null;

  return {
    item, items, range, rowRange, label, problem, offers, armed: !!armed, visible,
    /** The first and last X of the plotted data (what a blank end of the typed range means), or null. */
    extent,
    /** Edit the tool's own selection item (the Curve Fit wrapper restores a saved fit's range through it). */
    patch: set,
    focus: () => focusRangeTool(toolId),
    setX: (lo: number, hi: number, source: AnalysisRangeSelection["source"] = "typed") => { if (id) writeRangeX(toolId, id, lo, hi, source); },
    setRows: (from: number, to: number) => set({ rowRange: { from, to }, range: null }),
    clearX: () => set({ range: null }),
    clearRows: () => set({ rowRange: null }),
    clear: () => set({ range: null, rowRange: null, rowIds: null }),
    useVisible: () => visible && set({ range: { ...visible, source: "visible x range" }, rowRange: null }),
    arm: () => {
      setRegionPicked(null); // an older drag nobody took must not land as this one
      armRegionPick(toolId);
      setArmed({ back: plotTool === "region" ? "zoom" : plotTool });
      setPlotTool("region");
    },
    cancel: () => {
      if (armed) setPlotTool(armed.back);
    },
  };
}
