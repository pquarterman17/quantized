// A deleted fit result's curve stays off the plot: the worksheet keeps its saved
// fit, and coming back to the worksheet must not redraw the retained curve.

import { beforeEach, describe, expect, it } from "vitest";

import { fitResultId } from "../lib/fitAnalysisResult";
import type { AnalysisResult } from "../lib/analysisResult";
import type { Dataset, FitOverlay } from "../lib/types";
import { removeAnalysisResult } from "./analysisResultActions";
import { rememberCurveFitOverlay } from "./curveFitOverlay";
import { showRetainedCurve } from "./curveFitRemove";
import { retainFitted } from "./curveFitSession";
import { useApp } from "./useApp";

const sheet: Dataset = {
  id: "d1", name: "scan", fitSpec: { model: "Linear" },
  data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
};
const curve: FitOverlay = { datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [1, 2], curveFit: true };
const record = {
  version: 1, id: fitResultId("d1"), name: "Linear fit", producer: { id: "curve-fit", label: "Curve Fit", version: 1 },
  sources: [{ datasetId: "d1" }], outputs: [], createdAt: "2026-01-01T00:00:00Z",
} as unknown as AnalysisResult;

/** The dataset switch clears the curve; the open panel then puts the retained one back. */
const roundTrip = () => {
  useApp.setState({ fitOverlay: null });
  showRetainedCurve("d1");
  return useApp.getState().fitOverlay;
};

beforeEach(() => {
  useApp.setState({ datasets: [sheet], activeId: "d1", analysisResults: [record], fitOverlay: curve, history: [], future: [] });
  rememberCurveFitOverlay(curve);
  retainFitted({ result: {}, fitData: null, datasetId: "d1", model: "Linear", xKey: null, yKey: 0 }, sheet, curve);
});

describe("deleting a fit result, then switching datasets", () => {
  it("does not draw the curve again", () => {
    removeAnalysisResult(fitResultId("d1"));
    expect(roundTrip()).toBeNull();
  });

  it("does not draw it when the result was deleted while another worksheet was shown", () => {
    useApp.setState({ fitOverlay: null });
    removeAnalysisResult(fitResultId("d1"));
    expect(roundTrip()).toBeNull();
  });

  it("draws it again once Undo has brought the result back", () => {
    removeAnalysisResult(fitResultId("d1"));
    useApp.getState().undo();
    expect(roundTrip()).toBe(curve);
  });
});
