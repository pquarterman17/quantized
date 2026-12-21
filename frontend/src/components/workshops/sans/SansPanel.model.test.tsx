// SansPanel — the model fit, the resolution column and the Q range that the plot's handles and the typed
// boxes share. The backend is mocked (the numbers are tested in tests/test_calc_sans_resolution.py).

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ModelFitResult } from "../../../lib/api/sans";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import SansPanel from "./SansPanel";
import { guessPicks } from "./sansInput";
import { sansSheet } from "./sansOutput";
import { dqRange, resolutionWarnings } from "./sansResolution";

const { modelMock, powerMock, guinierMock, modelsMock } = vi.hoisted(() => ({ modelMock: vi.fn(), powerMock: vi.fn(), guinierMock: vi.fn(), modelsMock: vi.fn() }));
vi.mock("../../../lib/api/sans", () => ({ sansGuinier: guinierMock, sansPowerLaw: powerMock, sansTransform: vi.fn(), sansModelFit: modelMock }));
vi.mock("../../../lib/api/curvefit", async (orig) => ({ ...(await orig<object>()), listFitModels: modelsMock }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
const NG7: DataStruct = {
  time: [0.011, 0.021, 0.031, 0.041, 0.051, 0.061],
  values: Q.map((q) => [100 / (1 + (q * 40) ** 2), 1, 0.1 * q, q]),
  labels: ["I", "Idev", "Qdev", "Qmean"],
  units: ["1/cm", "1/cm", "Å⁻¹", "Å⁻¹"],
  metadata: { x_column_name: "Q", x_column_unit: "Å⁻¹" },
};
const USANS: DataStruct = { ...NG7, values: Q.map((q) => [100 * q, 1, 0.117]), labels: ["I", "Idev", "dQl"], units: ["1/cm", "1/cm", "Å⁻¹"] };
const SPHERE = {
  name: "SANS sphere", category: "SANS", nParams: 5, paramNames: ["scale (volume fraction)", "radius (Å)", "contrast (1e-6 Å⁻²)", "radius spread (σ/R)", "background (cm⁻¹)"],
  p0: [0.01, 50, 3, 0, 0], lb: [0, 0, null, 0, null], ub: [null, null, null, 0.5, null], hold: [false, false, true, true, false], note: "Only scale times contrast squared is in the data.",
};
const FIT: ModelFitResult = {
  model: "SANS sphere", param_names: SPHERE.paramNames, params: [0.01, 49.9, 3, 0, 0.02], errors: [0.0002, 1.7, null, null, 0.001], fixed: [false, false, true, true, false],
  chi2_red: 0.9, r2: 0.99, weighted: true, n_points: 6, used_indices: [0, 1, 2, 3, 4, 5], curve: [90, 80, 60, 40, 30, 20], curve_unsmeared: [95, 85, 62, 41, 30, 20],
  residuals: [0, 0, 0, 0, 0, 0], smearing: "pinhole", warnings: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  modelsMock.mockResolvedValue({ models: [SPHERE] });
  modelMock.mockResolvedValue(FIT);
  powerMock.mockRejectedValue(new Error("stop"));
  useApp.setState({ datasets: [{ id: "a", name: "ng7", data: NG7 }, { id: "u", name: "usans", data: USANS }], activeId: "a", status: "" });
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {} });
});

describe("the resolution column", () => {
  it("is found by name; Q stays the plotted X so the range handles work", () => {
    expect(guessPicks(NG7)).toEqual({ q: -1, i: 0, di: 1, dql: null, dq: 2 });
  });

  it("measures dQ/Q over the used points and warns when it is wide", () => {
    const data = { q: [0.01, 0.02], i: [1, 1], di: null, slit: null, dq: [0.005, 0.002] };
    expect(dqRange(data, [0, 1])).toEqual([0.1, 0.5]);
    expect(resolutionWarnings(data, [0, 1])[0]).toMatch(/50 % of Q/);
    expect(resolutionWarnings(data, [1])).toEqual([]);
    expect(dqRange({ ...data, slit: 0.1 }, [0, 1])).toBeNull();
  });
});

describe("the model fit", () => {
  it("sends the resolution, the holds and the model, and says it was smeared", async () => {
    render(<SansPanel />);
    fireEvent.change(await screen.findByLabelText("Analysis"), { target: { value: "model" } });
    await screen.findByLabelText("Start value of radius (Å)");
    expect(screen.getByLabelText("Hold contrast (1e-6 Å⁻²)")).toBeChecked();
    fireEvent.change(screen.getByLabelText("Start value of radius (Å)"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByTestId("sans-headline")).toHaveTextContent("radius = 49.9 ± 1.7 Å");
    expect(modelMock).toHaveBeenCalledWith(expect.objectContaining({
      model: "SANS sphere", p0: [null, 45, 3, 0, null], fixed: [false, false, true, true, false], dq: Q.map((q) => 0.1 * q),
    }));
    expect(within(screen.getByRole("group", { name: "Result conditions" })).getByText("Smeared: dQ")).toHaveAttribute("title", expect.stringMatching(/Gaussian resolution/));
    expect(screen.getByRole("img", { name: "Model residuals" })).toBeInTheDocument();
  });

  it("says plainly that nothing was smeared without a resolution column", async () => {
    modelMock.mockResolvedValue({ ...FIT, smearing: "none", warnings: ["Not smeared: no resolution column was given."] });
    render(<SansPanel />);
    fireEvent.change(await screen.findByLabelText("Analysis"), { target: { value: "model" } });
    await screen.findByLabelText("Start value of radius (Å)");
    fireEvent.change(screen.getByLabelText("Resolution column"), { target: { value: "none" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Not smeared: no resolution column (dQ or dQl) was picked.")).toBeInTheDocument(); // the warning sentence
    expect(within(screen.getByRole("group", { name: "Result conditions" })).getByText("Not smeared")).toBeInTheDocument(); // and the chip
    expect(modelMock.mock.calls[0]![0].dq).toBeUndefined();
  });

  it("sends the slit of USANS data to the power law instead of refusing", async () => {
    useApp.setState({ activeId: "u" });
    render(<SansPanel />);
    fireEvent.change(await screen.findByLabelText("Analysis"), { target: { value: "power" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("stop");
    expect(powerMock.mock.calls[0]![0].slit_length).toBe(0.117);
  });

  it("writes the model and its smeared curve into the sheet", () => {
    const data = { q: Q, i: Q.map((q) => 1 / q), di: Q.map(() => 1), slit: null, dq: null };
    const sheet = sansSheet({ mode: "model", res: FIT, data }, "ng7", "1/A", "1/cm");
    expect(sheet.data.labels).toEqual(["I", "I error", "model, smeared"]);
    expect(sheet.data.values[0]![2]).toBe(90);
    expect(sheet.look.xScale).toBe("log");
  });
});

describe("the Q range", () => {
  it("is the one range of the plot's handles and the typed boxes, sent as the limits, one per analysis", async () => {
    guinierMock.mockRejectedValue(new Error("stop"));
    render(<SansPanel />);
    await screen.findByLabelText("Analysis");
    await waitFor(() => expect(useAnalysisSelection.getState().selection?.items.length).toBeGreaterThan(0));
    act(() => useAnalysisSelection.getState().updateItem("a", { range: { lo: 0.02, hi: 0.05, source: "dragged" } }, "sans"));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("stop");
    expect(guinierMock.mock.calls[0]![0]).toMatchObject({ q_min: 0.02, q_max: 0.05 });
    // another analysis starts on the whole curve; coming back restores this range
    fireEvent.change(screen.getByLabelText("Analysis"), { target: { value: "power" } });
    await waitFor(() => expect(screen.getByTestId("sans-range")).toHaveTextContent("all data"));
    fireEvent.change(screen.getByLabelText("Analysis"), { target: { value: "guinier" } });
    await waitFor(() => expect(screen.getByTestId("sans-range")).toHaveTextContent("0.02"));
  });
});
