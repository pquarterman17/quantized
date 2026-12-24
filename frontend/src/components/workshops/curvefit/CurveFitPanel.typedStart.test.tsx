// Curve Fit, Start values (pass 19): the box never shows a number the fit will not use, and
// a typed start always registers, even when it equals the model's registry default.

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

async function openStarts() {
  render(<CurveFitPanel />);
  await modelsListed("Linear");
  fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
  fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
}
const box = (n: string) => screen.getByLabelText(`Start value of ${n}`) as HTMLInputElement;

describe("Curve Fit start values", () => {
  it("an untouched start box is blank and marked automatic, not a number the fit ignores", async () => {
    await openStarts();
    expect(box("m").value).toBe("");
    expect(box("m").placeholder).toBe("auto");
  });

  it("a typed start equal to the registry default is sent as typed; a blank one takes the data-driven guess", async () => {
    await openStarts();
    fireEvent.change(box("m"), { target: { value: "1" } }); // the registry default
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("0.98000"); // the fit landed
    expect(vi.mocked(fitModel).mock.calls[0]![0].p0).toEqual([1, 0.5]);
  });
});
