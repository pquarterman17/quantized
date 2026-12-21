// Curve Fit: a small-angle model is smeared by the data's bound X uncertainty (Qdev, the pinhole dQ; dQl, the slit),
// the result says by which column, and with none bound it says it was not smeared. Through the real panel and request.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import type { DataStruct, Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";

vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08];
const I = Q.map((q) => 100 / (1 + (q * 40) ** 2));
const withRes = (label: string): DataStruct => ({
  time: Q, values: Q.map((q, k) => [I[k]!, 0.05 * I[k]!, 0.1 * q]), labels: ["I", "Idev", label], units: ["1/cm", "1/cm", "1/A"],
  metadata: { x_column_name: "Q", x_column_unit: "1/A" },
});
const without: DataStruct = { time: Q, values: Q.map((_, k) => [I[k]!, 0.05 * I[k]!]), labels: ["I", "Idev"], units: ["1/cm", "1/cm"], metadata: { x_column_name: "Q", x_column_unit: "1/A" } };

let fetchMock: ReturnType<typeof vi.fn>;
const fitBody = (): Record<string, unknown> => JSON.parse(String(fetchMock.mock.calls.filter(([p]) => p === "/api/fitting/fit").at(-1)![1].body));

function load(data: DataStruct, answer: Record<string, unknown>): void {
  const roles = [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }, ...(data.labels.length > 2 ? [{ channel: 2, target: -1, axis: "x" as const, side: "both" as const }] : [])];
  const ds: Dataset = { id: "d1", name: "s.h5", data, errorRoles: roles };
  // Residual plots also asks for diagnostics wherever `window.matchMedia` exists (jsdom 31.3 added it): answer that
  // request in its own shape, and every other one with the fit.
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
  const diagnostics = { compare: { R2: 0.99, adjR2: 0.98, aic: 0, aicc: 0, bic: 0, rmse: 0, n: 8, p: 3 }, residuals: { qqX: [], qqY: [], durbinWatson: 2, runsTestZ: 0, runsTestP: 1, nRuns: 1, skewness: 0, kurtosis: 0 } };
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- a fetch stub answers with a promise
  fetchMock.mockImplementation((path: unknown) => (path === "/api/fitting/diagnostics" ? json(diagnostics)
    : json({ params: [0.01, 50, 3, 0, 0], errors: [0, 1, null, null, 0], yFit: I, residuals: Q.map(() => 0), R2: 0.99, chiSqRed: 1, nFree: 3, nPoints: 8, exitFlag: 1, ...answer })));
  useApp.setState({ datasets: [ds], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: { 0: 1 }, fitOverlay: null, curveFitOpen: true, xLim: null, plotTool: "pointer", regionPicked: null, qfitRoi: null, integral: null, selection: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({
    models: [
      { name: "Linear", category: "Linear", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] },
      { name: "SANS sphere", category: "SANS", paramNames: ["scale", "radius", "contrast", "spread", "bg"], nParams: 5, p0: [0.01, 50, 3, 0, 0], lb: [0, 0, null, 0, null], ub: [null, null, null, 0.5, null], hold: [false, false, true, true, false] },
    ],
  });
  vi.mocked(autoGuess).mockResolvedValue({ p0: [0.01, 50, 3, 0, 0] });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  useAnalysisSelection.getState().clear();
});
afterEach(() => vi.unstubAllGlobals());

async function fitSphere(): Promise<void> {
  render(<CurveFitPanel />);
  fireEvent.change(await screen.findByRole("combobox", { name: "Model" }), { target: { value: "SANS sphere" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Fit" })); });
  await waitFor(() => expect(fetchMock.mock.calls.some(([p]) => p === "/api/fitting/fit")).toBe(true));
}

describe("Curve Fit smears a small-angle model by the bound X uncertainty", () => {
  it("sends the Qdev column as the pinhole resolution and says it was smeared by it", async () => {
    load(withRes("Qdev"), { smearing: "pinhole", smearedBy: "Qdev" });
    await fitSphere();
    expect(fitBody()).toMatchObject({ model: "SANS sphere", resolution: Q.map((q) => 0.1 * q), resolution_kind: "pinhole", resolution_name: "Qdev" });
    expect(await screen.findByTestId("fit-smearing")).toHaveTextContent("Smeared by Qdev");
  });

  it("a dQl column is the slit length", async () => {
    load(withRes("dQl"), { smearing: "slit", smearedBy: "dQl" });
    await fitSphere();
    expect(fitBody()).toMatchObject({ resolution_kind: "slit", resolution_name: "dQl" });
    expect(await screen.findByTestId("fit-smearing")).toHaveTextContent("Smeared by dQl");
  });

  it("with no X uncertainty bound nothing is sent and the result says it was not smeared", async () => {
    load(without, { smearing: "none" });
    await fitSphere();
    expect(fitBody()).not.toHaveProperty("resolution");
    expect(await screen.findByTestId("fit-smearing")).toHaveTextContent(/^Not smeared/);
  });
});
