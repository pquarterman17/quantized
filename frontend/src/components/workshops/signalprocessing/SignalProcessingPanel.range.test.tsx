// Signal Processing over a chosen subset range (lane range-signal; owner decisions 2026-11-29). Every test goes
// through the window's own controls. The rows sent to the backend are compared with the subset worked out here from
// the data, and the backend's numbers on exactly that subset (savgol, numpy.fft) are pinned against scipy / numpy in
// tests/test_range_signal_scipy.py with the fixture this file shares (tests/fixtures/wire/range_signal.json).

import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fx from "../../../../../tests/fixtures/wire/range_signal.json";
import type { DataStruct, Dataset } from "../../../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useSignalOperationSeed } from "../../../store/signalOperationSeed";
import { useApp } from "../../../store/useApp";
import SignalProcessingPanel from "./SignalProcessingPanel";

const { correctionMock, spectralMock, createSignalMock, askParamsMock } = vi.hoisted(() => ({
  correctionMock: vi.fn(), spectralMock: vi.fn(), createSignalMock: vi.fn(), askParamsMock: vi.fn(),
}));
vi.mock("../../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api")>()), applyCorrections: correctionMock }));
vi.mock("../../../lib/api/spectralWorkbench", () => ({ runSpectralWorkbench: spectralMock }));
vi.mock("../../../store/signalWorksheetCommand", () => ({ createSignalWorksheetFromApp: createSignalMock }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: askParamsMock }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));

const X: number[] = fx.x;
const Y: number[] = fx.y;
const DATA: DataStruct = { time: X, values: Y.map((y) => [y]), labels: ["V"], units: ["mV"], metadata: { xUnit: "s" } };
const SHEET: Dataset = { id: "d1", name: "scope", data: DATA, excludedRows: fx.excludedRows };
const inX = (lo: number, hi: number) => (_x: number, i: number) => X[i] >= lo && X[i] <= hi && !fx.excludedRows.includes(i);

const header = () => screen.getByTestId("signal-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const sent = () => (correctionMock.mock.calls.at(-1)![0] as { dataset: DataStruct }).dataset;
const open = () => fireEvent.click(header());

async function shown() {
  render(<SignalProcessingPanel />);
  await screen.findByTestId("signal-range");
  await waitFor(() => expect(screen.getByRole("button", { name: "Create new worksheet" })).toBeEnabled());
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useSignalOperationSeed.setState({ op: null, nonce: 0 });
  correctionMock.mockImplementation(async ({ dataset }: { dataset: DataStruct }) => structuredClone(dataset));
  spectralMock.mockImplementation(async () => ({ time: [0, 1], values: [[1], [0.5]], labels: ["V · Magnitude"], units: ["mV"], metadata: {} }));
  createSignalMock.mockResolvedValue(null);
  askParamsMock.mockResolvedValue(null);
  useApp.setState({
    datasets: [SHEET], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, signalProcessingOpen: true, history: [], future: [],
  });
});

describe("Signal Processing over a subset range", () => {
  it("starts on the whole data without the excluded row, and says so", async () => {
    await shown();
    expect(sent().time).toEqual(X.filter((x) => x !== X[17]));
    expect(header()).toHaveTextContent("Signal range: all data");
  });

  it("a typed X range smooths exactly the points inside it, an excluded row left out", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    expect(sent().values.map((r) => r[0])).toEqual(Y.filter(inX(5, 14.5)));
    expect(header()).toHaveTextContent("Signal range: X 5 – 14.5 (typed)");
  });

  it("a typed row range (1-based source rows) smooths exactly those rows", async () => {
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", String(fx.rowFrom + 1));
    type("Row to", String(fx.rowTo + 1));
    await waitFor(() => expect(sent().time).toEqual(fx.subsetRows.map((r: number) => X[r])));
    expect(sent().values.map((r) => r[0])).toEqual(fx.subsetRows.map((r: number) => Y[r])); // = scipy's input rows
    expect(header()).toHaveTextContent("Signal range: rows 11 – 30");
  });

  it("a drag across the main plot fills the X boxes and is what the transform reads", async () => {
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [14.5, 5] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(5);
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    expect(header()).toHaveTextContent("(dragged)");
  });

  it("a range reads the analysis view whatever 'Use excluded/filtered rows' says", async () => {
    await shown();
    fireEvent.click(screen.getByRole("checkbox", { name: "Use excluded/filtered rows" }));
    await waitFor(() => expect(sent().time).toContain(X[17])); // ticked, no range: every worksheet row
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).not.toContain(X[17]));
  });

  it("the 'Use excluded/filtered rows' option is disabled, with the reason, while a range is set", async () => {
    await shown();
    const box = () => screen.getByRole("checkbox", { name: "Use excluded/filtered rows" });
    expect(box()).toBeEnabled();
    fireEvent.click(box());
    expect(box()).toBeChecked();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(box()).toBeDisabled());
    expect(box()).not.toBeChecked(); // what the run reads: the analysis view
    expect(box().closest("label")).toHaveAttribute("title", expect.stringMatching(/always reads the analysis view/));
    fireEvent.click(screen.getByRole("button", { name: "Whole data" }));
    await waitFor(() => expect(box()).toBeEnabled());
    expect(box()).toBeChecked();
  });

  it("when the graph's X is not the worksheet's X, drag and visible range are disabled with both columns named; a typed range still works", async () => {
    await shown();
    open();
    const drag = () => screen.getByRole("button", { name: "Drag on plot" });
    expect(drag()).toBeEnabled();
    act(() => { useApp.setState({ xKey: 0 }); }); // the graph's X is the column "V", the tool reads the worksheet's own X
    expect(drag()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/graph's X is V, this tool reads x/));
    expect(screen.getByRole("button", { name: "Use visible range" })).toBeDisabled();
    expect(screen.getByText(/X \(x\) From/)).toBeTruthy(); // the typed X range is labelled with the tool's own X column
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    act(() => { useApp.setState({ xKey: null, exchangeXY: true }); });
    expect(drag()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/Exchange X and Y axes/));
    act(() => { useApp.setState({ exchangeXY: false }); });
    expect(drag()).toBeEnabled();
  });

  it("Create records the range in the recipe, with the analysis-view row choice", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    fireEvent.click(screen.getByRole("button", { name: "Create new worksheet" }));
    await waitFor(() => expect(createSignalMock.mock.calls.length).toBe(1));
    const recipe = createSignalMock.mock.calls[0]![1];
    expect(recipe.fitRange).toEqual({ x: [5, 14.5] });
    expect(recipe.inputRows).toBe("analysis-view");
  });

  it("refuses a range with too few points for the smoothing window, never widening to the whole data", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "6");
    expect((await screen.findAllByText(/The signal range holds 3 points, fewer than the 11 the analysis needs/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Create new worksheet" })).toBeDisabled();
  });

  it("an FFT of a subset reads exactly the subset's rows", async () => {
    useApp.setState({ datasets: [{ ...SHEET, excludedRows: undefined }] }); // the fixture's FFT rows are contiguous
    await shown();
    fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "fft" } });
    open();
    type("X from", String(X[fx.fftRows[0]]));
    type("X to", String(X[fx.fftRows.at(-1)!]));
    const input = () => spectralMock.mock.calls.at(-1)![0] as DataStruct;
    await waitFor(() => expect(spectralMock.mock.calls.length > 0 && input().time).toEqual(fx.fftRows.map((r: number) => X[r])));
    expect(input().values.map((r) => r[0])).toEqual(fx.fftRows.map((r: number) => Y[r])); // numpy.fft.rfft's input
  });

  it("another window taking focus leaves this window's range and result unchanged, and nothing reruns", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create new worksheet" })).toBeEnabled());
    const calls = correctionMock.mock.calls.length;
    act(() => { seedAnalysisSelection("peaks", "tool-default"); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
    expect(correctionMock.mock.calls.length).toBe(calls);
    expect(header()).toHaveTextContent("Signal range: X 5 – 14.5");
  });
});
