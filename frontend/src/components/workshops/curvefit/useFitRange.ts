// Curve Fit's fit range, as the "Fit range" section drives it. The range lives
// on the Curve Fit analysis-selection item (`range`: X values, `rowRange`: source
// rows), the one place every fit mode and replay reads it from. This hook only
// edits it, on a user action:
//   * typed From / To (X values or worksheet rows);
//   * a drag across the main plot (the plot's region rubber-band, armed through
//     lib/regionPickOwner), which fills the X boxes;
//   * "Use visible range", and the pre-picked ranges the plot holds (Live-fit
//     band, ∫ region, selected rows), each OFFERED, never applied on its own.
// The zoom never sets anything. The two ends are shown on the main plot as edge
// lines while the window is open (store/fitRangeEdges; screen only).

import { useEffect, useMemo, useRef, useState } from "react";

import type { AnalysisRangeSelection, AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { fitRangeShapeRefusal, fitRangeText } from "../../../lib/fitRangeRule";
import { fullPlottedX } from "../../../lib/fitselectionActions";
import { plotRangeSelection, type PlotRangeInputs } from "../../../lib/plotRangeSelection";
import { armRegionPick, regionPickOwner, releaseRegionPick } from "../../../lib/regionPickOwner";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { setFitRangeEdges } from "./fitRangeEdgeLines";
import { useApp } from "../../../store/useApp";
import { finiteExtent, zoomedRange } from "./fitRange";

const SOURCE_LABEL: Record<AnalysisRangeSelection["source"], string> = {
  manual: "template",
  typed: "typed",
  dragged: "dragged",
  "visible x range": "visible range",
  "gadget region": "Live-fit band",
  "integration region": "∫ region",
  "selected rows": "selected rows",
};

export interface FitRangeOffer {
  label: string;
  apply: () => void;
}

export function useFitRange(active: Dataset | null) {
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
  const owner = useAnalysisSelection((s) => s.toolId);
  const selection = useAnalysisSelection((s) => s.selection);
  const updateItem = useAnalysisSelection((s) => s.updateItem);
  const [armed, setArmed] = useState<{ back: typeof plotTool } | null>(null);

  const id = active?.id ?? null;
  const item: AnalysisSelectionItem | null =
    owner === "curvefit" && id ? selection?.items.find((entry) => entry.datasetId === id) ?? null : null;
  const items = owner === "curvefit" ? selection?.items.length ?? 0 : 0;
  const range = item?.range ?? null;
  const rowRange = item?.rowRange ?? null;
  const set = (patch: Partial<Omit<AnalysisSelectionItem, "datasetId">>) => {
    if (id) updateItem(id, patch);
  };

  // Reopening on a saved fit (its "Edit / rerun…", or the window opened on a fitted sheet): the range
  // it was fitted over comes back once per worksheet, so the shown fit is current and a re-run fits the
  // same subset. Never again after that: "Whole data" then stays whole.
  const restored = useRef(new Set<string>());
  const saved = active?.fitSpec?.fitRange;
  useEffect(() => {
    if (!id || !item || restored.current.has(id)) return;
    restored.current.add(id);
    if (!saved || range || rowRange) return;
    if (saved.rows && items < 2) set({ rowRange: { from: saved.rows[0], to: saved.rows[1] } });
    else if (saved.x) set({ range: { lo: saved.x[0], hi: saved.x[1], source: "typed" } });
  });

  // A drag armed HERE lands as the X range (Baseline arms the same tool: only our own pick is taken).
  useEffect(() => {
    if (!armed) return;
    if (regionPicked && id && regionPickOwner() === "curvefit") {
      const [a, b] = regionPicked.x;
      set({ range: { lo: Math.min(a, b), hi: Math.max(a, b), source: "dragged" }, rowRange: null });
      releaseRegionPick("curvefit", regionPicked);
      setRegionPicked(null);
      setArmed(null);
      setPlotTool(armed.back);
    } else if (plotTool !== "region") {
      releaseRegionPick("curvefit");
      setArmed(null);
    }
  }, [armed, regionPicked, plotTool, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => releaseRegionPick("curvefit"), []);

  // The data's X extent once per dataset / column, not on every zoom frame.
  const extent = useMemo(() => (active ? finiteExtent(fullPlottedX(active.data, xKey)) : null), [active, xKey]);
  const visible = active && active.id === activeId ? zoomedRange(xLim, extent) : null;

  const offers = useMemo<FitRangeOffer[]>(() => {
    if (!active || !item) return [];
    const out: FitRangeOffer[] = [];
    const base: PlotRangeInputs = { qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, activeId, xKey, plottedX: () => fullPlottedX(active.data, xKey) };
    const one = (label: string, from: Partial<PlotRangeInputs>, rowIds?: number[]) => {
      const r = plotRangeSelection({ ...base, ...from });
      if (r && !(range && range.lo === r.lo && range.hi === r.hi)) {
        out.push({ label, apply: () => set({ range: { lo: r.lo, hi: r.hi, source: r.source }, rowRange: null, ...(rowIds ? { rowIds } : {}) }) });
      }
    };
    one("Use the Live-fit band", { qfitRoi, qfitRoiFor });
    one("Use the ∫ region", { integral });
    if (picked && picked.datasetId === active.id && picked.rows.length > 0) {
      const rows = [...new Set(picked.rows)].filter((row) => row >= 0 && row < active.data.time.length).sort((a, b) => a - b);
      one(`Use the ${rows.length} selected row${rows.length === 1 ? "" : "s"}`, { selection: picked }, rows);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, item, range?.lo, range?.hi, activeId, xKey, qfitRoi, qfitRoiFor, integral, picked]);

  // The edge lines: the range's ends in X (a row range: the X span of its rows).
  const ends = useMemo<[number, number] | null>(() => {
    if (!active || !item) return null;
    if (range && range.lo < range.hi) return [range.lo, range.hi];
    if (rowRange && rowRange.was === undefined && rowRange.refused === undefined && rowRange.from <= rowRange.to) {
      const x = fullPlottedX(active.data, item.xKey ?? xKey).slice(rowRange.from, rowRange.to + 1);
      return finiteExtent(x);
    }
    return null;
  }, [active, item, range, rowRange, xKey]);
  useEffect(() => {
    if (id) setFitRangeEdges(id, ends);
    return () => setFitRangeEdges("", null);
  }, [id, ends?.[0], ends?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const text = fitRangeText(item);
  const how = range && !rowRange ? ` (${SOURCE_LABEL[range.source]})` : "";
  const picks = item?.rowIds ? `${item.rowIds.length} selected row${item.rowIds.length === 1 ? "" : "s"}` : null;
  const label = `Fit range: ${[text ? `${text}${how}` : null, picks].filter(Boolean).join(" · ") || "all data"}`;
  const problem = item && active ? fitRangeShapeRefusal(item, active.data.time.length) : null;

  return {
    item, items, range, rowRange, label, problem, offers, armed: !!armed, visible,
    setX: (lo: number, hi: number, source: AnalysisRangeSelection["source"] = "typed") => set({ range: { lo, hi, source }, rowRange: null }),
    setRows: (from: number, to: number) => set({ rowRange: { from, to }, range: null }),
    clearX: () => set({ range: null }),
    clearRows: () => set({ rowRange: null }),
    clear: () => set({ range: null, rowRange: null, rowIds: null }),
    useVisible: () => visible && set({ range: { ...visible, source: "visible x range" }, rowRange: null }),
    arm: () => {
      armRegionPick("curvefit");
      setArmed({ back: plotTool === "region" ? "zoom" : plotTool });
      setPlotTool("region");
    },
    cancel: () => {
      if (armed) setPlotTool(armed.back);
    },
  };
}
