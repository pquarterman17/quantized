// Removing a fit's result takes its curve off the plot (GUI redesign 4.5).

import { beforeEach, describe, expect, it } from "vitest";

import { fitResultId } from "../lib/fitAnalysisResult";
import type { AnalysisResult } from "../lib/analysisResult";
import { removeAnalysisResult } from "./analysisResultActions";
import { useApp } from "./useApp";

const record = (id: string): AnalysisResult => ({
  version: 1, id, name: "Linear fit", producer: { id: "curve-fit", label: "Curve Fit", version: 1 },
  sources: [{ datasetId: "d1" }], outputs: [], createdAt: "2026-01-01T00:00:00Z",
} as unknown as AnalysisResult);

beforeEach(() => useApp.setState({
  analysisResults: [record(fitResultId("d1"))],
  fitOverlay: { datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [1, 2], curveFit: true },
  history: [], future: [],
}));

describe("removing a fit result", () => {
  it("removes its curve from the plot", () => {
    removeAnalysisResult(fitResultId("d1"));
    expect(useApp.getState().analysisResults).toEqual([]);
    expect(useApp.getState().fitOverlay).toBeNull();
  });

  it("leaves a curve that is not this fit's", () => {
    useApp.setState({ fitOverlay: { datasetId: "other", binding: { yKey: 0, xKey: null }, y: [1, 2], curveFit: true } });
    removeAnalysisResult(fitResultId("d1"));
    expect(useApp.getState().fitOverlay?.datasetId).toBe("other");
  });

  it("Undo brings the curve back with the result, and Redo removes both again", () => {
    const curve = useApp.getState().fitOverlay;
    removeAnalysisResult(fitResultId("d1"));
    useApp.getState().undo();
    expect(useApp.getState().analysisResults).toHaveLength(1);
    expect(useApp.getState().fitOverlay).toBe(curve);
    useApp.getState().redo();
    expect(useApp.getState().analysisResults).toEqual([]);
    expect(useApp.getState().fitOverlay).toBeNull();
  });

  it("does not draw the curve on an unrelated undo after the deletion", () => {
    removeAnalysisResult(fitResultId("d1"));
    useApp.getState().recordHistory("something else");
    useApp.getState().undo();
    expect(useApp.getState().fitOverlay).toBeNull();
  });
});
