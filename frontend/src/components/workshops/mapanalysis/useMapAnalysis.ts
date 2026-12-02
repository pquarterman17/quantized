// Map analysis workshop — state hook. Runs peak finding / ROI volume on the
// active 2-D map (/api/map-analysis/*) and commits the result TABLE as a NEW
// derived dataset through the shared result contract (store/commitComputedOutput):
// one undo step, no duplicate on a repeat, marked out of date when the map
// changes, inputs and settings recorded. The map itself is never edited.

import { useMemo, useState } from "react";

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { mapAnalysisSeed, mapReopenExtra } from "../../../lib/mapAnalysisReopenSeed";
import { backendMapColumns } from "../../../lib/mapBackendColumns";
import type { RoiPolygon } from "../../../lib/roiPolygon";
import { mapPeaks, mapVolume } from "../../../lib/api/mapAnalysis";
import type { DataStruct } from "../../../lib/types";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { mapDefaults } from "../analysisextras/columnPicks";
import { isAbortError } from "../workbench/useWorkbenchPreview";
import { useWorkbenchCommit } from "../workbench/useWorkbenchCommit";
import { useReopenSeed } from "../resultcommit/useReopenSession";
import { boundText, buildPeaksRequest, buildVolumeRequest, drawnBounds, drawnPolygon, emptyForm, summarize, type MapAnalysisForm } from "./mapAnalysisForm";

export const MAP_ANALYSIS_PRODUCER = { id: "map-analysis", label: "Map analysis", version: 2 } as const;

export interface MapAnalysisState {
  isMap: boolean;
  form: MapAnalysisForm;
  setForm: (patch: Partial<MapAnalysisForm>) => void;
  columns: { index: number; label: string }[];
  picks: [number, number, number];
  setPick: (slot: 0 | 1 | 2, index: number) => void;
  showPicks: boolean;
  hasDrawnBox: boolean;
  applyDrawnBox: () => void;
  hasDrawnPolygon: boolean;
  applyDrawnPolygon: () => void;
  busy: boolean;
  error: string | null;
  summary: string[];
  cancel: () => void;
  run: () => Promise<void>;
}

export function useMapAnalysis(): MapAnalysisState {
  const active = useActiveDataset();
  const resolveDataset = useApp((s) => s.resolveDataset);
  const mapRoi = useApp((s) => s.mapRoi);
  const mapPolygon = useApp((s) => s.mapPolygon);
  // "Open in Map analysis": the recorded settings (and polygon) when the session's checks passed (store/toolReopenMap.ts).
  const reopened = useReopenSeed("map-analysis", active?.id);
  const seed = useState(() => mapAnalysisSeed(reopened?.settings ?? null, reopened?.extra ?? null))[0];
  const [form, setFormState] = useState<MapAnalysisForm>(() => ({ ...emptyForm(), ...seed?.form }));
  const [userPicks, setUserPicks] = useState<[number, number, number] | null>(seed?.cols ?? null);
  // The polygon (space and axes included) the form's vertices were taken from; recorded so a reopen restores the same working shape.
  const [shape, setShape] = useState<RoiPolygon | null>(seed?.polygon ?? null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string[]>([]);
  const committing = useWorkbenchCommit();

  const data = active?.data;
  const map = data?.metadata?.["is2D"] === true;
  const columns = useMemo(() => (data ? data.labels.map((label, index) => ({ index, label })) : []), [data]);
  const defaults = useMemo(() => mapDefaults(active ?? null), [active]);
  const picks: [number, number, number] = userPicks ?? defaults ?? [-1, -1, -1];
  const havePicks = picks[0] >= 0 && picks[1] >= 0 && picks[2] >= 0;

  const applyDrawnBox = (): void => {
    if (!data) return;
    const r = drawnBounds(data, mapRoi, picks[2]);
    if (r.error !== undefined) { setError(!mapRoi && mapPolygon ? "A polygon is drawn, not a box: use \"Use polygon drawn on the map\" for it." : r.error); return; }
    setError(null);
    const [x0, x1, y0, y1] = r.bounds;
    setUserPicks(r.cols);
    setFormState((f) => ({ ...f, polygon: null, x0: boundText(x0), x1: boundText(x1), y0: boundText(y0), y1: boundText(y1) }));
  };

  const applyDrawnPolygon = (): void => {
    if (!data) return;
    const r = drawnPolygon(data, mapPolygon, picks[2]);
    if (r.error !== undefined) { setError(r.error); return; }
    setError(null);
    setUserPicks(r.cols);
    setShape(mapPolygon);
    setFormState((f) => ({ ...f, polygon: r.points }));
  };

  const run = async (): Promise<void> => {
    if (!active) return;
    const peaks = form.mode === "peaks";
    const built = peaks ? buildPeaksRequest(form) : buildVolumeRequest(form);
    if (built.error !== undefined) { setError(built.error); return; }
    setError(null);
    await committing.run(async (signal) => {
      try {
        const a = await resolveDataset(active.id);
        if (!a) throw new Error("the map is unavailable");
        signal.throwIfAborted();
        // No picks (typed bounds on a map with no default channels): send the columns the backend would choose, so the
        // result records the map it ran on and can reopen. A map the backend cannot resolve sends none, as before.
        const used = havePicks ? picks : backendMapColumns(a.data);
        const cols = used ? { x_col: used[0], y_col: used[1], z_col: used[2] } : {};
        const out: DataStruct = peaks
          ? await mapPeaks({ ...built.req, ...cols, dataset: a.data } as Parameters<typeof mapPeaks>[0], signal)
          : await mapVolume({ ...built.req, ...cols, dataset: a.data } as Parameters<typeof mapVolume>[0], signal);
        signal.throwIfAborted();
        const name = `${a.name} · ${peaks ? "map peaks" : "ROI volume"}`;
        const outcome = commitComputedOutput({
          producer: MAP_ANALYSIS_PRODUCER,
          sources: [{ id: a.id, computedOn: analysisDataFingerprint(a) }],
          settings: { ...built.req, ...cols, mode: form.mode },
          name,
          data: out,
          status: `created ${name}`,
          reopenExtra: used ? mapReopenExtra(a.data, used, form.polygon && !peaks ? shape : null) : undefined,
          quiet: true, // keep the map active: the panel and a repeat run still see it
        });
        if (outcome.kind === "refused") setError(outcome.reason);
        else setSummary(summarize(out, form.mode));
      } catch (e) {
        if (signal.aborted || isAbortError(e)) return;
        setError(e instanceof Error ? e.message : "map analysis failed");
      }
    });
  };

  return {
    isMap: map,
    form,
    // Typing a bound is choosing the rectangle again: the drawn polygon no longer applies.
    setForm: (patch) => setFormState((f) => ({ ...f, ...(["x0", "x1", "y0", "y1"].some((k) => k in patch) ? { polygon: null } : {}), ...patch })),
    columns,
    picks,
    setPick: (slot, index) => setUserPicks((p) => { const n: [number, number, number] = [...(p ?? picks)]; n[slot] = index; return n; }),
    showPicks: map && columns.length > 3,
    hasDrawnBox: mapRoi != null || mapPolygon != null,
    applyDrawnBox,
    hasDrawnPolygon: mapPolygon != null,
    applyDrawnPolygon,
    busy: committing.busy,
    error,
    summary,
    cancel: committing.abort,
    run,
  };
}
