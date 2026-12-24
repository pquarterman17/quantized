// Reopening Curve Fit on a saved fit restores the rows the fit was picked on (`fitRange.rowIds`), in the tool's own slot,
// with the window (useRestoreFitRange). It never restores a record whose rows moved, nor one whose picks cannot be read:
// a window restored without its picks would refit on more rows than the saved fit read. Driven through the real panel.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import type { Dataset, FitSpec } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";
import { useExtendCurve } from "./useExtendFitCurve";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(), fetchBookData: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(), listFitModels: vi.fn(), bootstrapFit: vi.fn(),
}));

const T = Array.from({ length: 12 }, (_, i) => i);
const SHEET: Dataset = {
  id: "d1", name: "run.csv",
  data: { time: T, values: T.map((t) => [2 * t + 1]), labels: ["y"], units: [""], metadata: {} },
};
const PICKS = [2, 3, 5, 6, 9];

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
    datasets: [SHEET], activeId: "d1", selectedIds: [], xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: true, xLim: null, plotTool: "pointer", regionPicked: null, selection: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, analysisResults: [], history: [], future: [], staleFits: [],
  });
});

const spec = (): FitSpec => useApp.getState().datasets[0]!.fitSpec!;
const xs = () => vi.mocked(fitModel).mock.calls.map(([req]) => (req as unknown as { x: number[] }).x);
const slotItem = () => toolSelectionOf(useAnalysisSelection.getState(), "curvefit")?.items.find((i) => i.datasetId === "d1");

async function fitOnPicks() {
  act(() => useApp.setState({ selection: { datasetId: "d1", rows: PICKS } }));
  const view = render(<CurveFitPanel />);
  await screen.findAllByRole("option", { name: "Linear" });
  fireEvent.click(screen.getByTestId("cf-fit-range"));
  fireEvent.click(screen.getByRole("button", { name: `Use the ${PICKS.length} selected rows` }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^(Fit|Refit)$/ })); });
  return view;
}
async function reopen() {
  useAnalysisSelection.getState().clear();
  act(() => useApp.setState({ selection: null }));
  const view = render(<CurveFitPanel />);
  await screen.findAllByRole("option", { name: "Linear" });
  await screen.findByTestId("cf-fit-range");
  return view;
}

describe("reopening Curve Fit on a fit that read picked rows", () => {
  it("restores the picks with the window in its own slot, and the refit reads exactly those rows", async () => {
    const view = await fitOnPicks();
    expect(spec().fitRange?.rowIds).toEqual(PICKS);
    expect(xs().at(-1)).toEqual(PICKS);
    view.unmount();
    await reopen();
    expect(slotItem()?.rowIds).toEqual(PICKS);
    expect(slotItem()?.range).toMatchObject({ lo: PICKS[0], hi: PICKS.at(-1) });
    expect(screen.getByTestId("cf-fit-range")).toHaveTextContent("5 selected rows");
    vi.mocked(fitModel).mockClear();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^(Fit|Refit)$/ })); });
    expect(xs()).toEqual([PICKS]);
  });

  it("restores nothing when the record says its rows moved", async () => {
    const view = await fitOnPicks();
    const ds = useApp.getState().datasets[0]!;
    useApp.setState({ datasets: [{ ...ds, fitSpec: { ...ds.fitSpec!, fitRange: { rows: [-1, -1] } } }] });
    view.unmount();
    const second = await reopen();
    expect(slotItem()?.rowIds ?? null).toBeNull();
    expect(slotItem()?.range ?? null).toBeNull();
    expect(slotItem()?.rowRange ?? null).toBeNull();
    second.unmount();
    // Even a record still carrying picks beside the moved marker restores none of them.
    const again = useApp.getState().datasets[0]!;
    useApp.setState({ datasets: [{ ...again, fitSpec: { ...again.fitSpec!, fitRange: { rows: [-1, -1], rowIds: PICKS } } }] });
    useAnalysisSelection.getState().clear();
    render(<CurveFitPanel />);
    await screen.findByTestId("cf-fit-range");
    expect(slotItem()?.rowIds ?? null).toBeNull();
  });

  it("restores nothing, not even the window, when the picks cannot be read", async () => {
    const view = await fitOnPicks();
    const ds = useApp.getState().datasets[0]!;
    view.unmount();
    for (const bad of [[2.5, 3], [2, 99], [-1, 4], []]) {
      useApp.setState({ datasets: [{ ...ds, fitSpec: { ...ds.fitSpec!, fitRange: { x: [2, 9], rowIds: bad } } }] });
      const again = await reopen();
      expect(slotItem()?.rowIds ?? null, JSON.stringify(bad)).toBeNull();
      expect(slotItem()?.range ?? null, JSON.stringify(bad)).toBeNull();
      again.unmount();
    }
  });

  it("a fit with no picks restores its window as before", async () => {
    act(() => useApp.setState({ datasets: [{ ...SHEET, fitSpec: { model: "Linear", params: [2, 1], fitRange: { x: [3, 7] } } as unknown as FitSpec }] }));
    await reopen();
    expect(slotItem()?.range).toMatchObject({ lo: 3, hi: 7 });
    expect(slotItem()?.rowIds ?? null).toBeNull();
  });
});
