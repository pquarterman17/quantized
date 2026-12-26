// Who reads the drawn working polygon (`store.mapPolygon`). Map analysis is the ONLY tool that turns it into a saved
// result (its reopen, "Open in Map analysis", replays the recorded polygon: MapAnalysisPanel.reopen.test.tsx). Every other
// workshop consumer REFUSES a drawn polygon (polygonRefusals.test.ts), so there is no Crop / grid / ROI result on a polygon
// to reopen. A new reader of `mapPolygon` must be added here on purpose, with its reopen (if it saves a result on the
// polygon) or its refusal test.

import { describe, expect, it } from "vitest";

const modules = import.meta.glob(["./**/*.ts", "./**/*.tsx", "!./**/*.test.ts", "!./**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const READERS: Record<string, string> = {
  "./components/Stage/useMapPolygon.ts": "the Stage's polygon tool (draws and edits it)",
  "./components/workshops/analysisselection/useToolAnalysisSelection.ts": "the capture signature (a polygon in the provenance)",
  "./lib/analysisSelection.ts": "the capture (a polygon in the provenance)",
  "./store/analysisSelection.ts": "the capture (a polygon in the provenance)",
  "./store/rois.ts": "the working-shape slot itself",
  "./store/roisLaterRun.ts": "the slot's own save action (loads on demand)",
  "./components/workshops/mapanalysis/useMapAnalysis.ts": "ROI volume: the one saved result on a polygon (reopens)",
  "./components/workshops/mapgrid/useMapGrid.ts": "refuses (polygonRefusal)",
  "./components/workshops/mapops/useMapOps.ts": "refuses (polygonRefusal)",
  "./components/workshops/roicuts/BoxCard.tsx": "refuses (box stats)",
  "./components/workshops/roicuts/useBoxStats.ts": "refuses (box stats)",
  "./components/workshops/roicuts/useRoiBatch.ts": "refuses (polygonRefusal)",
  "./components/workshops/roicuts/useRoiCuts.ts": "refuses (cutGuards.boxProblem) and saves it as a saved ROI, not a result",
};

describe("readers of the drawn map polygon", () => {
  it("are exactly the known ones", () => {
    const found = Object.entries(modules).filter(([, src]) => /\bmapPolygon\b/.test(src)).map(([p]) => p).filter((p) => !p.endsWith("/architecture.test.ts")).sort();
    expect(found).toEqual(Object.keys(READERS).sort());
  });

  it("every workshop reader other than Map analysis refuses a polygon rather than reading it", () => {
    const refusing = Object.keys(READERS).filter((p) => /\/workshops\/(mapgrid|mapops|roicuts)\//.test(p));
    expect(refusing).toHaveLength(6);
    for (const p of refusing) expect(modules[p], p).toMatch(/polygonRefusal|boxProblem|polygonDrawn/);
  });
});
