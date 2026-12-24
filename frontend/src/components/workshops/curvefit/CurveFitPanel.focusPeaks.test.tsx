// Focusing another range tool (Peaks) must not touch an open Curve Fit window: its inputs, Review
// inputs, range header and result stay identical, no fit or guess request fires, and the result is not
// marked out of date. Focus only decides which tool edge lines show and which slot a plot drag fills.
// Real store, real panels (library fit, own equation, global fit).

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { modelsListed, pickModel } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, fitEquation, listFitModels, validateEquation } from "../../../lib/api/curvefit";
import { findPeaks } from "../../../lib/api/peaks";
import { globalFitJob, type GlobalFitResult } from "../../../lib/api/globalFit";
import { pollJob } from "../../../lib/jobs";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import PeaksPanel from "../peaks/PeaksPanel";
import CurveFitPanel from "./CurveFitPanel";
import { useExtendCurve } from "./useExtendFitCurve";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(), fetchBookData: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(), listFitModels: vi.fn(), validateEquation: vi.fn(), fitEquation: vi.fn(), bootstrapFit: vi.fn(),
}));
vi.mock("../../../lib/api/fitStats", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/fitStats")>()),
  fitBands: vi.fn(async (req: { x: number[]; params: number[] }) => ({ yFit: req.x.map((x) => req.params[0]! * x + req.params[1]!) })),
}));
vi.mock("../../../lib/api/globalFit", () => ({ globalFitJob: vi.fn() }));
vi.mock("../../../lib/api/peaks", () => ({ findPeaks: vi.fn(), fitMultiPeak: vi.fn(), fitPeak: vi.fn() }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../../lib/jobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/jobs")>()),
  pollJob: vi.fn(), cancelJob: vi.fn(),
}));
vi.mock("../../../store/analysisResultActions", () => ({ registerAnalysisResult: vi.fn() }));

const realResolve = useApp.getState().resolveDataset;
const T = Array.from({ length: 30 }, (_, i) => i);
const DS: Dataset = {
  id: "d1", name: "d1.csv",
  data: { time: T, values: T.map((t) => [2 * t + 1, 3 * t]), labels: ["A", "B"], units: ["", ""], metadata: {} },
};
const LINEAR = { name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] };
const GFIT: GlobalFitResult = {
  paramNames: ["m", "b"], params: [[2, 1], [3, 0]], errors: [[0, 0], [0, 0]], shared: [], yFit: [[], []],
  R2: [1, 1], RMSE: [0, 0], chiSqRed: 1, nTotal: 0, nFree: 4, exitFlag: 1,
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({ models: [LINEAR] });
  vi.mocked(autoGuess).mockResolvedValue({ p0: [1, 0] } as Awaited<ReturnType<typeof autoGuess>>);
  vi.mocked(fitModel).mockImplementation((async (req: { x: number[] }) => ({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, nPoints: req.x.length, yFit: req.x.map(() => 0), residuals: req.x.map(() => 0),
  })) as never);
  vi.mocked(validateEquation).mockResolvedValue({ ok: true, params: ["m", "b"] });
  vi.mocked(fitEquation).mockImplementation((async (req: { x: number[] }) => ({
    params: [2, 1], paramNames: ["m", "b"], yFit: req.x.map(() => 0), nPoints: req.x.length,
  })) as never);
  vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
  vi.mocked(pollJob).mockResolvedValue(GFIT);
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [], background: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [DS], activeId: "d1", selectedIds: [], xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: true, peaksOpen: true, xLim: null, plotTool: "pointer", regionPicked: null, selection: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, analysisResults: [], history: [], future: [], resolveDataset: realResolve,
  });
  useExtendCurve.getState().set(false);
});

const win = (id: string) => document.querySelector(`[data-tool-window="${id}"]`) as HTMLElement;
const counts = () => [fitModel, autoGuess, fitEquation, globalFitJob].map((f) => vi.mocked(f as (...a: unknown[]) => unknown).mock.calls.length);
const type = (root: HTMLElement, name: string, value: string) => fireEvent.change(within(root).getByLabelText(name), { target: { value } });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });

/** Set Curve Fit's range to 5..20, run `fit` (its own action), then bring Peaks up on 10..25 and focus it. */
async function withPeaksFocused(fit: () => Promise<void>, library = false) {
  render(<><CurveFitPanel /><PeaksPanel /></>);
  await modelsListed("Linear", "Model", within(win("curvefit"))); // Peaks has a "Model" field too
  fireEvent.mouseDown(win("curvefit"));
  fireEvent.click(within(win("curvefit")).getByTestId("cf-fit-range"));
  type(win("curvefit"), "X from", "5");
  type(win("curvefit"), "X to", "20");
  await fit();
  await settle();
  // Two sections of the library fit arrive in their own chunks. On a loaded machine they came after the
  // first text was read, and the later text then differed for that reason alone.
  for (const section of library ? ["Manage presets", "Output to worksheet"] : []) {
    await waitFor(() => expect(win("curvefit").textContent).toContain(section), { timeout: 10000 });
  }
  // The residual plots settle on their own request, for the same reason.
  await waitFor(() => expect(win("curvefit").textContent).not.toContain("loading plots"), { timeout: 10000 });
  await settle();
  const before = { text: win("curvefit").textContent, counts: counts() };
  fireEvent.mouseDown(win("peaks"));
  fireEvent.click(within(win("peaks")).getByTestId("peaks-range"));
  type(win("peaks"), "X from", "10");
  type(win("peaks"), "X to", "25");
  await settle();
  await settle();
  return before;
}

function expectUntouched(before: { text: string | null; counts: number[] }) {
  expect(useAnalysisSelection.getState().toolId).toBe("peaks");
  expect(win("curvefit").textContent).toBe(before.text); // inputs, Review inputs, range header, result: identical
  expect(counts()).toEqual(before.counts); // no fit or guess request fired
  expect(within(win("curvefit")).queryByText(/Out of date/)).toBeNull();
  expect(within(win("curvefit")).getByTestId("cf-fit-range")).toHaveTextContent("Fit range: X 5 – 20");
}

function expectFocusBack() {
  const before = counts();
  fireEvent.mouseDown(win("curvefit"));
  expect(useRangeEdges.getState().focused).toBe("curvefit");
  expect(useRangeEdges.getState().byTool.curvefit!.lines.map((l) => l.value)).toEqual([5, 20]);
  expect(useRangeEdges.getState().byTool.peaks!.lines.map((l) => l.value)).toEqual([10, 25]);
  expect(counts()).toEqual(before); // nothing reruns
}

describe("focusing Peaks leaves an open Curve Fit window as it was", () => {
  it("library fit", async () => {
    const before = await withPeaksFocused(async () => {
      await act(async () => { fireEvent.click(within(win("curvefit")).getByRole("button", { name: "Fit" })); });
    }, true);
    expect(before.counts[0]).toBeGreaterThan(0);
    expectUntouched(before);
    expectFocusBack();
  });

  it("own equation", async () => {
    const before = await withPeaksFocused(async () => {
      pickModel("custom:", within(win("curvefit")).getByRole("combobox", { name: "Model" }));
      fireEvent.change(await screen.findByPlaceholderText("y = a*exp(-x/t) + c"), { target: { value: "m*x + b" } });
      await screen.findByLabelText("guess m");
      await act(async () => { fireEvent.click(within(win("curvefit")).getByRole("button", { name: "Fit" })); });
      await waitFor(() => expect(vi.mocked(fitEquation).mock.calls.length).toBeGreaterThan(0));
    });
    expect(before.counts[2]).toBeGreaterThan(0);
    expectUntouched(before);
    expectFocusBack();
  });

  it("global fit", async () => {
    act(() => useApp.setState({ yKeys: [0, 1] }));
    const before = await withPeaksFocused(async () => {
      fireEvent.click(within(win("curvefit")).getByRole("button", { name: "Global fit" }));
      fireEvent.click(within(win("curvefit")).getByTestId("cf-fit-range")); // the section is rebuilt for this mode, closed
      const go = await screen.findByRole("button", { name: "Fit globally" });
      await act(async () => { fireEvent.click(go); });
      await waitFor(() => expect(vi.mocked(globalFitJob).mock.calls.length).toBeGreaterThan(0));
    });
    expectUntouched(before);
    expectFocusBack();
  });
});
