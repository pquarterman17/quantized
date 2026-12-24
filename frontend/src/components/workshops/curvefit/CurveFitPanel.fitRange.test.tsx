// Curve Fit's Fit range section (owner decisions, 2026-11-29): the range is chosen on purpose,
// by a drag across the main plot or typed (X values or worksheet rows), never by the zoom or a
// pre-picked region. Every test goes through the panel's own controls, and the rows the fit
// receives are compared with the subset worked out here from the data.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import { armRegionPick } from "../../../lib/regionPickOwner";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  fetchBookData: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));

const X = Array.from({ length: 21 }, (_, i) => 100 + i * 10); // 100..300, rows 1..21
const DS: Dataset = {
  id: "d1",
  name: "raman.txt",
  data: { time: X, values: X.map((x) => [Math.exp(-(((x - 200) / 20) ** 2))]), labels: ["I"], units: [""], metadata: {} },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({
    models: [
      { name: "Linear", category: "Linear", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] },
      { name: "Lorentzian", category: "Peak", paramNames: ["A", "x₀", "γ"], nParams: 3, p0: [1, 0, 1], lb: [], ub: [] },
    ],
  });
  vi.mocked(fitModel).mockImplementation(async (req) => ({
    params: [1, 200, 20], errors: [0.1, 1, 1], R2: 0.98, chiSqRed: 1, nPoints: req.x.length, nFree: 3,
    yFit: req.x.map(() => 0), residuals: req.x.map((_, i) => (i % 2 ? 1 : -1) * 0.01 * ((i % 3) + 1)),
  }));
  vi.mocked(autoGuess).mockResolvedValue({ p0: [1, 0] } as Awaited<ReturnType<typeof autoGuess>>);
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: true, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
  });
});

const fittedX = (): number[] => vi.mocked(fitModel).mock.calls.at(-1)![0].x;
const header = () => screen.getByTestId("cf-fit-range");
const model = () => screen.getByRole("combobox", { name: /model/i });
const alerts = () => screen.getAllByRole("alert").map((el) => el.textContent).join(" | ");
// Fit switches to the Results tab; the section lives in Setup.
const setup = () => fireEvent.click(screen.getByRole("tab", { name: "Setup" }));
const open = () => fireEvent.click(header());
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

async function fit(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^(Fit|Refit)$/ }));
  });
}
async function ready() {
  const view = render(<CurveFitPanel />);
  await screen.findAllByRole("option", { name: /^Lorentzian/ });
  return view;
}

describe("Fit range section", () => {
  it("is closed by default and says the whole data is fitted", async () => {
    await ready();
    expect(header()).toHaveAttribute("aria-expanded", "false");
    expect(header()).toHaveTextContent("Fit range: all data");
    await fit();
    expect(fittedX()).toEqual(X);
  });

  it("zoom changes nothing; Use visible range applies it, labelled", async () => {
    await ready();
    act(() => useApp.setState({ xLim: [150, 250] }));
    expect(header()).toHaveTextContent("Fit range: all data");
    await fit();
    expect(fittedX()).toEqual(X);
    setup();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Use visible range" }));
    expect(header()).toHaveTextContent("Fit range: X 150 – 250 (visible range)");
    await fit();
    expect(fittedX()).toEqual(X.filter((x) => x >= 150 && x <= 250));
    // zooming on afterwards does not move it
    act(() => useApp.setState({ xLim: [null, 180] }));
    expect(header()).toHaveTextContent("X 150 – 250");
  });

  it("a drag across the main plot fills the X boxes and is what the fit reads", async () => {
    await ready();
    fireEvent.change(model(), { target: { value: "Lorentzian" } });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    expect(useApp.getState().plotTool).toBe("region");
    act(() => {
      useApp.getState().setRegionPicked({ x: [240, 160] }); // the plot's rubber-band
      useApp.getState().setPlotTool("zoom");
    });
    expect(useApp.getState().regionPicked).toBeNull(); // consumed here
    expect(useApp.getState().plotTool).toBe("pointer"); // back to the user's tool
    expect(screen.getByLabelText("X from")).toHaveValue(160);
    expect(screen.getByLabelText("X to")).toHaveValue(240);
    expect(header()).toHaveTextContent("Fit range: X 160 – 240 (dragged)");
    await fit();
    expect(fittedX()).toEqual(X.filter((x) => x >= 160 && x <= 240));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Whole data" }));
    expect(header()).toHaveTextContent("all data");
    await fit();
    expect(fittedX()).toEqual(X);
  });

  it("typed X From / To fit every point inside, ends included", async () => {
    await ready();
    open();
    type("X from", "130");
    type("X to", "210");
    expect(header()).toHaveTextContent("Fit range: X 130 – 210 (typed)");
    await fit();
    expect(fittedX()).toEqual([130, 140, 150, 160, 170, 180, 190, 200, 210]);
    expect(screen.getByTestId("cf-fit-range-note")).toHaveTextContent("Fit range: X 130 – 210"); // the Results tab says it too
  });

  it("typed rows are SOURCE rows, 1-based and inclusive; an excluded row inside stays out", async () => {
    await ready();
    act(() => useApp.setState({ datasets: [{ ...DS, excludedRows: [5] }] })); // row 6 (X = 150) excluded
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "3");
    type("Row to", "8");
    expect(header()).toHaveTextContent("Fit range: rows 3 – 8");
    await fit();
    expect(fittedX()).toEqual([120, 130, 140, 160, 170]); // rows 3, 4, 5, 7, 8; row 6 is excluded
  });

  it("a pre-picked ∫ region is offered and applied only when clicked", async () => {
    await ready();
    act(() => useApp.setState({ integral: { xlo: 140, xhi: 220, area: 1, context: { datasetId: "d1", xKey: null } } }));
    expect(header()).toHaveTextContent("all data"); // never applied on its own
    await fit();
    expect(fittedX()).toEqual(X);
    setup();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Use the ∫ region" }));
    expect(header()).toHaveTextContent("Fit range: X 140 – 220 (∫ region)");
    await fit();
    expect(fittedX()).toEqual(X.filter((x) => x >= 140 && x <= 220));
  });

  it("refuses, with the reason, a From not below To, too few points and rows off the sheet", async () => {
    await ready();
    open();
    type("X from", "250");
    type("X to", "150");
    expect(alerts()).toContain("From (250) must be below its To (150)");
    await fit();
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();

    type("X from", "100");
    type("X to", "110"); // two points
    fireEvent.change(model(), { target: { value: "Lorentzian" } });
    await fit();
    expect((await screen.findAllByText(/fewer than the model's 3 free parameters/)).length).toBeGreaterThan(0);
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();

    setup();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "15");
    type("Row to", "40");
    expect(alerts()).toContain("beyond the worksheet's 21 rows");
    await fit();
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
  });

  it("never takes a drag the Baseline workshop armed", async () => {
    await ready();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => armRegionPick("baseline")); // Baseline's "Fit from region" re-armed the tool
    act(() => useApp.getState().setRegionPicked({ x: [160, 240] }));
    expect(useApp.getState().regionPicked).toEqual({ x: [160, 240] }); // left for Baseline
    expect(header()).toHaveTextContent("all data");
  });

  it("Cancel goes back to the tool the user had and changes nothing", async () => {
    await ready();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(useApp.getState().plotTool).toBe("pointer");
    expect(header()).toHaveTextContent("all data");
  });

  it("shows the range's two ends on the main plot while open, and takes them off on close", async () => {
    const view = await ready();
    open();
    type("X from", "130");
    type("X to", "210");
    expect(useRangeEdges.getState().byTool.curvefit?.lines.map((l) => l.value)).toEqual([130, 210]);
    view.unmount();
    expect(useRangeEdges.getState().byTool.curvefit).toBeUndefined();
  });
});
