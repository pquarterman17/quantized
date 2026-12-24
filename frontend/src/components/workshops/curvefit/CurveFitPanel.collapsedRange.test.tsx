// Bug-hunt 29 F-A: the single Curve Fit window refused nothing when a FREE parameter had min = max (the fit
// came back with null parameters). It now refuses before any request, in the global panel's words; a held
// row is exempt.

import { fireEvent, render, screen } from "@testing-library/react";
import { modelsListed } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import type { DataStruct } from "../../../lib/types";
import { retainFitted } from "../../../store/curveFitSession";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4], values: [[1], [3], [5], [7], [9]], labels: ["y"], units: [""], metadata: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  retainFitted(null, null);
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  vi.mocked(autoGuess).mockResolvedValue({ p0: [0.30007, 0.5] } as Awaited<ReturnType<typeof autoGuess>>);
  vi.mocked(fitModel).mockResolvedValue({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 2,
    yFit: [1, 3, 5, 7, 9], residuals: [0, 0, 0, 0, 0],
  });
  useApp.setState({
    datasets: [{ id: "d1", name: "run.dat", data: DATA }], activeId: "d1",
    xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null, analysisResults: [],
    curveFitOpen: true, toolWindowLayout: {},
  });
});

const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
async function openStarts() {
  render(<CurveFitPanel />);
  await modelsListed("Linear");
  fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
  fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
}
const collapse = () => {
  fireEvent.change(box("Lower bound of m"), { target: { value: "2" } });
  fireEvent.change(box("Upper bound of m"), { target: { value: "2" } });
};

describe("Curve Fit: min = max on a free parameter", () => {
  it("is refused before any request, saying how to hold it", async () => {
    await openStarts();
    collapse();
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect((await screen.findAllByText(/m: min equals max \(2\).*tick Hold to hold it at that value, or widen the range/)).length).toBeGreaterThan(0);
    expect(fitModel).not.toHaveBeenCalled();
  });

  it("is a fit when the row is held", async () => {
    await openStarts();
    collapse();
    fireEvent.change(box("Start value of m"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText("Hold m fixed"));
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("0.98000");
    expect(vi.mocked(fitModel).mock.calls[0]![0].fixed).toEqual([true, false]);
  });
});
