// Curve Fit batch: a fit whose peak is not in the data (peakRangeNotes) is FLAGGED in the row's warning column;
// the row still completed (the fit ran and its numbers are kept), and a clean fit has no flag.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import type { Dataset, FitModel } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import CurveFitBatchSection from "./CurveFitBatchSection";
import { rowsFromModel } from "../../../lib/fitParams";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
}));
vi.mock("../../../store/analysisResultActions", () => ({ registerAnalysisResult: vi.fn() }));

const LINEAR: FitModel = { name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] };
const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["Y"], units: [""], metadata: {} },
});
const ok = (params: number[], exitFlag = 1) => ({ params, errors: [0, 0], R2: 1, RMSE: 0, chiSqRed: 0, nPoints: 3, exitFlag });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fitModel).mockReset();
  const datasets = ["a", "b", "c"].map(sheet);
  useApp.setState({
    datasets, activeId: "a", selectedIds: ["a", "b", "c"], analysisResults: [], history: [], future: [],
    resolveDataset: async (id: string) => datasets.find((d) => d.id === id),
  });
  useAnalysisSelection.setState({
    toolId: "curvefit",
    selection: captureAnalysisSelection({
      datasets, activeId: "a", selectedIds: ["a", "b", "c"], xKey: null, yKeys: [0],
      seriesOrder: null, errKeys: {}, selection: null, range: null,
    }, "library"),
  });
  usePendingOps.setState({ ops: [] });
});


const NOTE = "The fitted peak centre (343) is outside the fitted range (0 to 2). The data do not contain this peak.";

describe("CurveFitBatchSection - peak range notes", () => {
  it("shows the note in the row's warning column and keeps the row completed", async () => {
    vi.mocked(fitModel)
      .mockResolvedValueOnce(ok([2, 3])).mockResolvedValueOnce({ ...ok([4, 5]), peakRangeNotes: [{ code: "peak-centre-outside-range", peak: null, param: "m", value: 343, lo: 0, hi: 2, text: NOTE }] })
      .mockResolvedValueOnce(ok([6, 7]));
    render(<CurveFitBatchSection modelName="Linear" model={LINEAR} paramRows={rowsFromModel(LINEAR)} weightMode="none" manualKey={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Run Curve Fit (Linear) batch" }));
    await waitFor(() => expect(usePendingOps.getState().ops).toHaveLength(0));
    await screen.findByRole("button", { name: "Create summary worksheet" });
    expect(screen.getAllByText(NOTE)).toHaveLength(1); // only the flagged worksheet's row
    expect(screen.getAllByText("Completed").length).toBeGreaterThanOrEqual(3);
  });
});
