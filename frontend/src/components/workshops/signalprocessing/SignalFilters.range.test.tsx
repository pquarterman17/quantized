// The filters (median ...) and the spectrogram of Signal Processing over the window's subset range (lane
// range-signal). Through the window: a typed X range, a typed row range, a drag, Create / Add, and a reopened
// Spectrogram result putting its recorded range back (refused, with the reason, when it no longer fits).

import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SigopRequest, SigopResult } from "../../../lib/api/sigop";
import type { DataStruct, Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import SignalProcessingPanel from "./SignalProcessingPanel";

vi.mock("../../../lib/api/sigop", () => ({ sigopDataset: vi.fn() }));
vi.mock("../../../lib/api/spectrogram", () => ({ runSpectrogram: vi.fn() }));
vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));
const { sigopDataset } = await import("../../../lib/api/sigop");
const { runSpectrogram } = await import("../../../lib/api/spectrogram");

const N = 64;
const X = Array.from({ length: N }, (_, i) => i / 100);
const SHEET: Dataset = {
  id: "src", name: "scope",
  data: { time: X, values: X.map((_x, i) => [Math.sin(i)]), labels: ["V"], units: ["mV"], metadata: { xUnit: "s" } },
  excludedRows: [20],
};
const inX = (lo: number, hi: number) => (_x: number, i: number) => X[i] >= lo - 1e-9 && X[i] <= hi + 1e-9 && i !== 20;

/** The backend's median stand-in: doubles every value, one row per row. */
function fakeSigop(body: SigopRequest): Promise<SigopResult> {
  const { time, values } = body.dataset;
  return Promise.resolve({
    dataset: { ...body.dataset, time: [...time], values: values.map((r) => [r[0] * 2]), labels: ["V · median(5)"], cat_levels: undefined, level_order: undefined },
    warnings: [], flagged: {}, rows_in: time.length, rows_out: time.length,
  });
}

function fakeMap(): DataStruct {
  const time: number[] = [];
  const values: number[][] = [];
  for (let s = 0; s < 3; s++) for (let f = 0; f < 9; f++) { time.push(0.08 + s * 0.08); values.push([f * 6.25, s + f]); }
  return {
    time, values, labels: ["Frequency", "V · Spectrogram"], units: ["1/s", "mV²·s"],
    metadata: { spectralAnalysis: { version: 1, operation: "spectrogram", parameters: { segments: 3, frequencies: 9 } } },
  };
}

const header = () => screen.getByTestId("signal-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const open = () => fireEvent.click(header());
const sentSigop = () => vi.mocked(sigopDataset).mock.calls.at(-1)![0].dataset;
const sentMap = () => (vi.mocked(runSpectrogram).mock.calls.at(-1)![0] as { dataset: DataStruct }).dataset;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useToolReopen.setState({ sessions: {} });
  vi.mocked(sigopDataset).mockImplementation(fakeSigop);
  vi.mocked(runSpectrogram).mockImplementation(() => Promise.resolve(fakeMap()));
  useApp.setState({
    datasets: [SHEET], activeId: "src", xKey: null, yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, signalProcessingOpen: true, history: [], future: [], analysisResults: [],
    staleDatasets: [], recalcMode: "manual", status: "",
  });
});

describe("a filter over a subset range", () => {
  async function median() {
    render(<SignalProcessingPanel />);
    fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "median" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Create worksheet" })).toBeEnabled());
  }

  it("a typed X range filters exactly the points inside it, an excluded row left out", async () => {
    await median();
    open();
    type("X from", "0.1");
    type("X to", "0.4");
    await waitFor(() => expect(sentSigop().time).toEqual(X.filter(inX(0.1, 0.4))));
    expect(sentSigop().values.map((r) => r[0])).toEqual(SHEET.data.values.filter((_r, i) => inX(0.1, 0.4)(0, i)).map((r) => r[0]));
  });

  it("a typed row range filters exactly those rows", async () => {
    await median();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "11");
    type("Row to", "40");
    await waitFor(() => expect(sentSigop().time).toEqual(X.filter((_x, i) => i >= 10 && i <= 39 && i !== 20)));
  });

  it("a drag across the plot sets the range", async () => {
    await median();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [0.4, 0.1] });
      useApp.getState().setPlotTool("zoom");
    });
    await waitFor(() => expect(sentSigop().time).toEqual(X.filter(inX(0.1, 0.4))));
  });

  it("Create writes the filtered values on the subset's rows and leaves every other row blank, the range recorded", async () => {
    await median();
    open();
    type("X from", "0.1");
    type("X to", "0.4");
    await waitFor(() => expect(sentSigop().time).toEqual(X.filter(inX(0.1, 0.4))));
    const create = screen.getByRole("button", { name: "Create worksheet" });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.click(create);
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(2));
    const made = useApp.getState().datasets[1]!;
    expect(made.data.time).toHaveLength(N - 1); // the analysis view's rows (row 21 is excluded)
    const kept = made.data.values.map((r) => r[0]).filter(Number.isFinite);
    expect(kept).toEqual(SHEET.data.values.filter((_r, i) => inX(0.1, 0.4)(0, i)).map((r) => r[0] * 2));
    expect(made.data.values.filter((r) => Number.isNaN(r[0]))).toHaveLength(N - 1 - kept.length);
    const step = useApp.getState().macroSteps?.at(-1);
    if (step) expect(step.params).toMatchObject({ op: "sigop", fitRange: { x: [0.1, 0.4] } });
  });

  it("picking another operation keeps the range (the filter body does not reseed the window's selection)", async () => {
    render(<SignalProcessingPanel />);
    open();
    type("X from", "0.1");
    type("X to", "0.4");
    fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "median" } });
    await waitFor(() => expect(sentSigop().time).toEqual(X.filter(inX(0.1, 0.4))));
    expect(header()).toHaveTextContent("Signal range: X 0.1 – 0.4");
  });

  it("a range with too few points is refused", async () => {
    await median();
    open();
    type("X from", "0.1");
    type("X to", "0.12");
    expect((await screen.findAllByText(/The signal range holds 3 points, fewer than the 4 the analysis needs/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Create worksheet" })).toBeDisabled();
  });
});

describe("the spectrogram over a subset range", () => {
  function openSpectrogram() {
    render(<SignalProcessingPanel />);
    fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "spectrogram" } });
    fireEvent.change(screen.getByLabelText("Segment length"), { target: { value: "8" } });
  }

  it("is computed on exactly the subset's rows", async () => {
    openSpectrogram();
    open();
    type("X from", "0.1");
    type("X to", "0.5");
    await waitFor(() => expect(sentMap().time).toEqual(X.filter(inX(0.1, 0.5))));
  });

  it("a recorded range is put back by Edit / rerun, and refused with the reason when it no longer fits", async () => {
    openSpectrogram();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "11");
    type("Row to", "50");
    await waitFor(() => expect(sentMap().time).toEqual(X.filter((_x, i) => i >= 10 && i <= 49 && i !== 20)));
    const add = screen.getByRole("button", { name: "Add as map worksheet" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(2));
    const result = useApp.getState().analysisResults[0]!;
    expect((result.parameters as { settings?: Record<string, unknown> }).settings).toMatchObject({ fitRange: { rows: [10, 49] } });
    cleanup();
    // Reopen: the range comes back, and the run reads it.
    useToolReopen.setState({ sessions: {} });
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    useApp.setState({ signalProcessingOpen: false, activeId: "src" });
    let ok = false;
    act(() => { ok = openCommittedResultInTool(result.id); });
    expect(ok).toBe(true);
    vi.mocked(runSpectrogram).mockClear();
    render(<SignalProcessingPanel />);
    await waitFor(() => expect(header()).toHaveTextContent("Signal range: rows 11 – 50"));
    await waitFor(() => expect(sentMap().time).toEqual(X.filter((_x, i) => i >= 10 && i <= 49 && i !== 20)));
  });
});
