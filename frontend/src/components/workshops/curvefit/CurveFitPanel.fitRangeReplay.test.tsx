// The Fit range rides with the fit: the saved fit records it, a re-run from the saved result
// ("Edit / rerun") reopens on it, a recorded pipeline step replays it as the same rows, and a replay
// whose rows are gone or whose range holds too few points refuses with the reason instead of fitting
// all the data. The curve is drawn over the fitted range only, and across all the data on request.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import { fitStepParams } from "../../../lib/fitStepParams";
import { fitSpecFromStepParams } from "../../../lib/fitStepDecode";
import { makeStep } from "../../../lib/pipeline";
import type { Dataset, FitSpec } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { executeSteps } from "../pipeline/executeSteps";
import CurveFitPanel from "./CurveFitPanel";
import { useExtendCurve } from "./useExtendFitCurve";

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

const T = Array.from({ length: 12 }, (_, i) => i);
const sheet = (rows = 12, extra: Partial<Dataset> = {}): Dataset => ({
  id: "d1", name: "run.csv", ...extra,
  data: { time: T.slice(0, rows), values: T.slice(0, rows).map((t) => [2 * t + 1]), labels: ["y"], units: [""], metadata: {} },
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  useExtendCurve.getState().set(false);
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  vi.mocked(fitModel).mockImplementation((async (req: { x: number[] }) => ({
    params: [2, 1], errors: [0.1, 0.2], R2: 1, RMSE: 0, nPoints: req.x.length, nFree: 2, yFit: req.x.map((x) => 2 * x + 1),
  })) as never);
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [sheet()], activeId: "d1", selectedIds: [], xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: true, xLim: null, plotTool: "pointer", regionPicked: null, selection: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, analysisResults: [], history: [], future: [], staleFits: [],
  });
});

const header = () => screen.getByTestId("cf-fit-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const xs = () => vi.mocked(fitModel).mock.calls.map(([req]) => (req as unknown as { x: number[] }).x);
const spec = (): FitSpec => useApp.getState().datasets[0]!.fitSpec!;

async function fitOver(kind: "x" | "rows") {
  const view = render(<CurveFitPanel />);
  await screen.findAllByRole("option", { name: "Linear" });
  fireEvent.click(header());
  if (kind === "rows") {
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "4");
    type("Row to", "8");
  } else {
    type("X from", "3");
    type("X to", "7");
  }
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^(Fit|Refit)$/ })); });
  return view;
}

describe("the range rides with the saved fit", () => {
  it("records the chosen X range, and reopening the window on that sheet shows it and refits the same rows", async () => {
    const view = await fitOver("x");
    expect(spec().fitRange).toEqual({ x: [3, 7] });
    expect(spec().rowIds).toEqual([3, 4, 5, 6, 7]);
    view.unmount();
    // "Edit / rerun…" opens Curve Fit on the source sheet with a fresh selection
    useAnalysisSelection.getState().clear();
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Linear" });
    expect(await screen.findByTestId("cf-fit-range")).toHaveTextContent("Fit range: X 3 – 7");
    vi.mocked(fitModel).mockClear();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^(Fit|Refit)$/ })); });
    expect(xs()).toEqual([[3, 4, 5, 6, 7]]);
  });

  it("records a row range as rows, and reopens on it", async () => {
    const view = await fitOver("rows");
    expect(spec().fitRange).toEqual({ rows: [3, 7] });
    view.unmount();
    useAnalysisSelection.getState().clear();
    render(<CurveFitPanel />);
    expect(await screen.findByTestId("cf-fit-range")).toHaveTextContent("Fit range: rows 4 – 8");
  });

  it("never restores a range whose rows were all deleted as a live range", async () => {
    const view = await fitOver("rows");
    const ds = useApp.getState().datasets[0]!;
    useApp.setState({ datasets: [{ ...ds, fitSpec: { ...ds.fitSpec!, fitRange: { rows: [-1, -1] } } }] });
    view.unmount();
    useAnalysisSelection.getState().clear();
    render(<CurveFitPanel />);
    await screen.findByTestId("cf-fit-range");
    const item = useAnalysisSelection.getState().selection?.items.find((entry) => entry.datasetId === "d1");
    expect(item?.rowRange ?? null).toBeNull();
    expect(header()).not.toHaveTextContent("rows 0");
  });

  it("a recorded pipeline step replays the same rows; a row range replays as rows", async () => {
    for (const kind of ["x", "rows"] as const) {
      const view = await fitOver(kind);
      const params = fitStepParams("Linear", spec());
      expect(params.fitRange).toEqual(spec().fitRange);
      expect(fitSpecFromStepParams(params).fitRange).toEqual(spec().fitRange);
      const want = xs().at(-1)!;
      vi.mocked(fitModel).mockClear();
      const step = makeStep("fit", "Fit", "qz.fit()", params);
      const { log } = await executeSteps([step], "d1");
      expect(log[step.id]!.status).toBe("ok");
      expect(xs()).toEqual([want]);
      view.unmount();
      useApp.setState({ datasets: [sheet()] });
      useAnalysisSelection.getState().clear();
    }
  });
});

describe("a replay that cannot reproduce the range refuses, with the reason", () => {
  async function replayOn(rows: number, patch: Partial<FitSpec> = {}) {
    const view = await fitOver("rows");
    const params = { ...fitStepParams("Linear", spec()), ...patch };
    view.unmount();
    useApp.setState({ datasets: [sheet(rows)] });
    vi.mocked(fitModel).mockClear();
    const step = makeStep("fit", "Fit", "qz.fit()", params);
    const { log } = await executeSteps([step], "d1");
    return log[step.id]!;
  }

  it("rows that are no longer on the sheet", async () => {
    const entry = await replayOn(6);
    expect(entry.status).toBe("failed");
    expect(entry.note).toMatch(/beyond the worksheet's 6 rows/);
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled(); // never the whole sheet instead
  });

  it("a sheet whose row count changed", async () => {
    const entry = await replayOn(10, { fitRange: undefined } as unknown as Partial<FitSpec>);
    expect(entry.status).toBe("failed");
    expect(entry.note).toMatch(/rows no longer match the worksheet \(10 rows now, 12 when fitted\)/);
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
  });

  it("a range that holds too few points for the model", async () => {
    const view = await fitOver("rows");
    const params = { ...fitStepParams("Linear", spec()), p0: [1, 0, 1, 1, 1, 1, 1, 1, 1], lower: Array(9).fill(null), upper: Array(9).fill(null) };
    view.unmount();
    vi.mocked(fitModel).mockClear();
    const step = makeStep("fit", "Fit", "qz.fit()", params);
    const { log } = await executeSteps([step], "d1");
    expect(log[step.id]!.status).toBe("failed");
    expect(log[step.id]!.note).toMatch(/holds 5 points, fewer than the model's 9 free parameters/);
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
  });
});

describe("the recalculation graph", () => {
  it("refits the saved subset when the data change, and refuses (never fits all the data) when its rows are gone", async () => {
    const view = await fitOver("rows");
    view.unmount();
    const kept = spec();
    vi.mocked(fitModel).mockClear();
    const { recomputeStaleFits } = await import("../../../store/recalcFits");
    const run = () => recomputeStaleFits(useApp.setState, useApp.getState);
    useApp.setState({ staleFits: ["d1"] });
    await run();
    expect(xs()).toEqual([[3, 4, 5, 6, 7]]); // rows 4..8
    vi.mocked(fitModel).mockClear();
    useApp.setState({ datasets: [{ ...sheet(6), fitSpec: kept }], staleFits: ["d1"] });
    await run();
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/recalc fit failed: .*beyond the worksheet's 6 rows/);
  });
});

describe("the fitted curve", () => {
  const overlayY = () => useApp.getState().fitOverlay!.y;

  it("is drawn over the fitted range only, and across all the data when extended", async () => {
    act(() => useApp.setState({ datasets: [sheet(12, { excludedRows: [10] })] }));
    await fitOver("x");
    fireEvent.click(screen.getByRole("tab", { name: "Setup" })); // Fit switched to Results
    expect(overlayY()).toEqual(T.map((t) => (t >= 3 && t <= 7 ? 2 * t + 1 : null)));
    fireEvent.click(screen.getByRole("checkbox", { name: /Extend the curve/ }));
    await waitFor(() => expect(overlayY()).toEqual(T.map((t) => (t === 10 ? null : 2 * t + 1)))); // every analysis row; the excluded row stays out
    fireEvent.click(screen.getByRole("checkbox", { name: /Extend the curve/ }));
    await waitFor(() => expect(overlayY()).toEqual(T.map((t) => (t >= 3 && t <= 7 ? 2 * t + 1 : null))));
  });
});
