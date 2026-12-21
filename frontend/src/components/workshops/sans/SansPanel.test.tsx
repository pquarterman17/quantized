// SansPanel — column and unit guesses, the request each analysis sends, the slit refusal and the table
// text. The backend is mocked; the numbers themselves are tested in tests/test_calc_sans.py.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GuinierResult, PowerLawResult } from "../../../lib/api/sans";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import SansPanel from "./SansPanel";
import { guessPicks, guessQUnit, slitLength } from "./sansInput";
import { derivedPayload, guinierPayload } from "./sansPlots";
import { guinierRows, rowsToText } from "./sansTable";

const { guinierMock, powerMock, transformMock } = vi.hoisted(() => ({ guinierMock: vi.fn(), powerMock: vi.fn(), transformMock: vi.fn() }));
vi.mock("../../../lib/api/sans", () => ({ sansGuinier: guinierMock, sansPowerLaw: powerMock, sansTransform: transformMock }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
const SANS: DataStruct = {
  time: Q,
  values: Q.map((q) => [100 * Math.exp(-((q * 30) ** 2) / 3), 1]),
  labels: ["I", "Idev"],
  units: ["1/cm", "1/cm"],
  metadata: { x_column_name: "Q", x_column_unit: "Å⁻¹" },
};
const USANS: DataStruct = {
  time: Q,
  values: Q.map((q) => [100 * q, 1, 0.117]),
  labels: ["I", "Idev", "dQl"],
  units: ["1/cm", "1/cm", "Å⁻¹"],
  metadata: { x_column_name: "Q", x_column_unit: "Å⁻¹" },
};

const GUINIER: GuinierResult = {
  form: "sphere", size_name: "Rg", intercept_name: "I(0)", size: 30, size_err: 0.5, size_err_scaled: 0.5, i0: 100, i0_err: 1, i0_err_scaled: 1,
  slope: -300, slope_err: 5, intercept: 4.6, intercept_err: 0.01, q_first: 0.01, q_last: 0.04, qsize_min: 0.3, qsize_max: 1.2, qsize_limit: 1.3,
  over_limit: false, n_points: 4, index_first: 0, index_last: 3, used_indices: [0, 1, 2, 3], chi2_red: 1, r2: 0.99, weighted: true, curvature_t: 0.5,
  upturn: false, auto: true, points_skipped_low_q: 0, x: [1e-4, 4e-4, 9e-4, 1.6e-3], y: [4.57, 4.48, 4.33, 4.12], y_err: [0.01, 0.01, 0.01, 0.01],
  residuals: [0.1, -0.2, 0.1, 0], warnings: ["Only 4 points in the range."], notes: [], thickness: null, radius_uniform: 38.7, length_unit: "Å",
};
const POWER: PowerLawResult = {
  exponent: 3.2, exponent_err: 0.05, exponent_fixed: false, constant: 2e-4, constant_err: 1e-5, background: 0.05, background_err: 0.002, background_fitted: true,
  q_first: 0.01, q_last: 0.06, n_points: 6, decades: 0.78, chi2_red: 1.1, weighted: true, reading: "A slope between −3 and −4 can come from a rough surface.",
  used_indices: [0, 1, 2, 3, 4, 5], curve: [3, 2, 1.5, 1.2, 1, 0.9], warnings: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  guinierMock.mockResolvedValue(GUINIER);
  powerMock.mockResolvedValue(POWER);
  useApp.setState({ datasets: [{ id: "a", name: "sans", data: SANS }, { id: "u", name: "usans", data: USANS }], activeId: "a", status: "" });
});

describe("small-angle input reading", () => {
  it("finds Q, I, dI and dQl by name and the Q unit by unit", () => {
    expect(guessPicks(USANS)).toEqual({ q: -1, i: 0, di: 1, dql: 2, dq: null });
    expect(guessQUnit("nm⁻¹", "Q")).toBe("1/nm");
    expect(guessQUnit("Å⁻¹", "Q")).toBe("1/A");
    expect(guessQUnit("", "Q (1/nm)")).toBe("1/nm");
    expect(guessQUnit("", "Q")).toBeNull();
    expect(slitLength([0.117, 0.117])).toBe(0.117);
    expect(slitLength([0, 0])).toBeNull();
  });
});

describe("SansPanel", () => {
  it("runs a Guinier fit with the picked columns and shows the radius, the warning and the table", async () => {
    render(<SansPanel />);
    await waitFor(() => expect(screen.getByLabelText("Error column")).toHaveValue("1"));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByTestId("sans-headline")).toHaveTextContent("Rg = 30.00 ± 0.50 Å, I(0) = 100.0 ± 1.0");
    expect(guinierMock).toHaveBeenCalledWith(expect.objectContaining({ q: Q, di: Q.map(() => 1), form: "sphere", auto: true, q_unit: "1/A" }));
    expect(screen.getByText("Only 4 points in the range.")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Guinier plot/ })).toBeInTheDocument();
    expect(screen.getByText(/Q·Rg, last point/)).toBeInTheDocument();
  });

  it("sends the slit width of USANS data so the route can refuse a radius", async () => {
    guinierMock.mockRejectedValueOnce(new Error("These data are slit smeared (slit length dQl = 0.117 1/A)."));
    useApp.setState({ activeId: "u" });
    render(<SansPanel />);
    await waitFor(() => expect(screen.getByLabelText("Slit width column")).toHaveValue("2"));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("slit smeared");
    expect(guinierMock).toHaveBeenCalledWith(expect.objectContaining({ slit_length: 0.117 }));
  });

  it("runs a power-law fit with the exponent held and the background fitted", async () => {
    render(<SansPanel />);
    fireEvent.change(screen.getByLabelText("Analysis"), { target: { value: "power" } });
    fireEvent.change(screen.getByLabelText("Exponent held"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText(/rough surface/)).toBeInTheDocument();
    expect(powerMock).toHaveBeenCalledWith(expect.objectContaining({ n_fixed: 4, fit_background: true }));
  });

  it("keeps a result when the plot's selection moves off its worksheet (the sheet or figure it made)", async () => {
    render(<SansPanel />);
    await waitFor(() => expect(useAnalysisSelection.getState().selection?.items.length).toBeGreaterThan(0));
    act(() => useAnalysisSelection.getState().updateItem("a", { range: { lo: 0.02, hi: 0.05, source: "typed" } }, "sans"));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByTestId("sans-headline");
    act(() => useAnalysisSelection.setState({ toolId: null, selection: null, parked: {} }));
    expect(screen.getByTestId("sans-headline")).toBeInTheDocument();
    expect(screen.queryByText(/run again/)).toBeNull();
  });

  it("says when the settings changed after a result", async () => {
    render(<SansPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByTestId("sans-headline");
    fireEvent.change(screen.getByLabelText("Guinier form"), { target: { value: "rod" } });
    expect(await screen.findByText(/run again/)).toBeInTheDocument();
    expect(screen.queryByTestId("sans-headline")).toBeNull();
  });
});

describe("small-angle figures and table", () => {
  it("builds a Guinier plot with ascending x and equal series lengths, the line reaching Q² = 0", () => {
    const p = guinierPayload(GUINIER, Q, SANS.values.map((r) => r[0]!), "1/A");
    const x = p.data[0] as number[];
    expect(x[0]).toBe(0);
    expect(x).toEqual([...x].sort((a, b) => a - b));
    p.data.forEach((col) => expect((col as unknown[]).length).toBe(x.length));
    expect((p.data[3] as (number | null)[])[0]).toBeCloseTo(GUINIER.intercept, 12);
  });

  it("writes the table with full precision and a header, as CSV and TSV", () => {
    const text = rowsToText(guinierRows(GUINIER, "1/A", "1/cm"), ",");
    expect(text.split("\n")[0]).toBe("quantity,value,error,unit");
    expect(text).toContain("Rg (sphere),30,0.5,Å");
    expect(rowsToText(guinierRows(GUINIER, "1/nm", "1/cm"), "\t")).toContain("Rg (sphere)\t30\t0.5\tnm");
  });

  it("plots a derived sheet as points against its x", () => {
    const p = derivedPayload({ kind: "kratky", name: "Kratky", x: [1, 2], y: [3, 4], y_err: null, x_label: "Q", y_label: "Q²·I", used_indices: [0, 1], slit_smeared: false });
    expect(p.data).toEqual([[1, 2], [3, 4]]);
  });
});
