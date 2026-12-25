// Resample over a subset range (lane range-signal; owner decisions 2026-11-29). The range bounds the INPUT (only the
// subset is interpolated) and the OUTPUT grid (an explicit grid reaching outside it is refused). Every test goes
// through the window's controls; the rows sent are compared with the subset worked out here, and the numbers the
// backend computes on exactly such a subset (numpy.interp) are pinned in tests/test_range_signal_scipy.py.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fx from "../../../../../tests/fixtures/wire/range_signal.json";
import type { ResampleRequest, ResampleResult } from "../../../lib/api/resample";
import type { DataStruct, Dataset } from "../../../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useResampleDialog } from "../../../store/resampleDialog";
import { useApp } from "../../../store/useApp";
import ResamplePanel from "./ResamplePanel";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));
vi.mock("../../../lib/api/resample", () => ({ resampleDataset: vi.fn() }));
vi.mock("../../../lib/api/sigop", () => ({ sigopDataset: vi.fn() }));
const { resampleDataset } = await import("../../../lib/api/resample");
const { sigopDataset } = await import("../../../lib/api/sigop");

const X: number[] = fx.x;
const Y: number[] = fx.y;
const DATA: DataStruct = { time: X, values: Y.map((y) => [y]), labels: ["V"], units: ["mV"], metadata: {} };
const SHEET: Dataset = { id: "d1", name: "scope", data: DATA, excludedRows: fx.excludedRows };
const OTHER: Dataset = { id: "d2", name: "other", data: DATA };
const inX = (lo: number, hi: number) => (_x: number, i: number) => X[i] >= lo && X[i] <= hi && !fx.excludedRows.includes(i);

function fakeBackend(body: ResampleRequest): Promise<ResampleResult> {
  const { time, values } = body.dataset;
  const n = body.n_points ?? 2;
  const grid = Array.from({ length: n }, (_, k) => time[0] + ((time[time.length - 1] - time[0]) * k) / (n - 1));
  return Promise.resolve({
    dataset: { time: grid, values: grid.map((_g, k) => [values[Math.min(k, values.length - 1)][0]]), labels: body.dataset.labels, units: body.dataset.units, metadata: {} },
    warnings: [], source_range: [time[0], time[time.length - 1]], rows_in: time.length, rows_out: n,
  });
}

const header = () => screen.getByTestId("resample-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const sent = () => (vi.mocked(resampleDataset).mock.calls.at(-1)![0] as ResampleRequest).dataset;
const open = () => fireEvent.click(header());

async function shown() {
  render(<ResamplePanel />);
  await screen.findByTestId("resample-range");
  fireEvent.change(screen.getByRole("textbox", { name: "Number of points" }), { target: { value: "9" } });
  await waitFor(() => expect(screen.getByRole("list", { name: "Resample results" }).textContent).toContain("scope: "));
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  vi.mocked(resampleDataset).mockImplementation(fakeBackend);
  useApp.setState({
    datasets: [SHEET, OTHER], folders: [], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0], seriesOrder: null, xLim: null,
    plotTool: "pointer", regionPicked: null, qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
    macroRecording: true, macroSteps: [], history: [], future: [],
  });
  useResampleDialog.setState({ seed: ["d1"] });
});

describe("Resample over a subset range", () => {
  it("starts on every analysis row, and says so", async () => {
    await shown();
    expect(sent().time).toEqual(X.filter((_x, i) => !fx.excludedRows.includes(i)));
    expect(header()).toHaveTextContent("Resample range: all data");
  });

  it("a typed X range interpolates exactly the points inside it", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    expect(sent().values.map((r) => r[0])).toEqual(Y.filter(inX(5, 14.5)));
  });

  it("a typed row range (1-based source rows) interpolates exactly those rows", async () => {
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", String(fx.rowFrom + 1));
    type("Row to", String(fx.rowTo + 1));
    await waitFor(() => expect(sent().time).toEqual(fx.subsetRows.map((r: number) => X[r])));
  });

  it("a drag across the main plot fills the X boxes", async () => {
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [14.5, 5] });
      useApp.getState().setPlotTool("zoom");
    });
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    expect(header()).toHaveTextContent("(dragged)");
  });

  it("an explicit grid reaching outside the range is refused, never extrapolated", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    fireEvent.change(screen.getByLabelText("Target grid"), { target: { value: "range" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stop"), { target: { value: "12" } });
    expect(await screen.findByText(/reaches outside the range \(X 5 to 14.5\)/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Create/ })).toBeDisabled();
  });

  it("Create records the range in the replayable step, and the result is the subset's resample", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Create/ })).toBeEnabled());
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Create/ })));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(3));
    const [step] = useApp.getState().macroSteps;
    expect(step!.params).toMatchObject({ op: "resample", mode: "n_points", nPoints: 9, fitRange: { x: [5, 14.5] } });
    expect(useApp.getState().datasets[2]!.data.time[0]).toBe(5);
  });

  it("a range with two datasets ticked is refused (row numbers mean different points on two worksheets)", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    fireEvent.click(screen.getByRole("checkbox", { name: "other" }));
    expect(await screen.findByText(/A subset range reads one worksheet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Create/ })).toBeDisabled();
  });

  it("Reduce rows reads the same range: the reduction is computed on exactly the subset", async () => {
    vi.mocked(sigopDataset).mockImplementation(async (body) => ({ dataset: { ...body.dataset }, warnings: [], flagged: {}, rows_in: body.dataset.time.length, rows_out: body.dataset.time.length }));
    await shown();
    fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "reduce" } });
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(vi.mocked(sigopDataset).mock.calls.at(-1)![0].dataset.time).toEqual(X.filter(inX(5, 14.5))));
    expect(vi.mocked(sigopDataset).mock.calls.at(-1)![0].dataset.values.map((r) => r[0])).toEqual(Y.filter(inX(5, 14.5)));
  });

  it("when the graph's X is not the worksheet's X, drag and visible range are disabled with both columns named", async () => {
    await shown();
    open();
    const drag = () => screen.getByRole("button", { name: "Drag on plot" });
    expect(drag()).toBeEnabled();
    act(() => { useApp.setState({ xKey: 0 }); });
    expect(drag()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/graph's X is V, this tool reads x/));
    expect(screen.getByRole("button", { name: "Use visible range" })).toBeDisabled();
    act(() => { useApp.setState({ xKey: null, exchangeXY: true }); });
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/Exchange X and Y axes/));
    act(() => { useApp.setState({ exchangeXY: false, activeId: "d2" }); });
    // Another worksheet plotted: the guard names both sheets; the range item belongs to d1, so the section is not offered at all.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Drag on plot" })).toBeNull());
  });

  it("another window taking focus leaves this window's range and result unchanged, and nothing reruns", async () => {
    await shown();
    open();
    type("X from", "5");
    type("X to", "14.5");
    await waitFor(() => expect(sent().time).toEqual(X.filter(inX(5, 14.5))));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Create/ })).toBeEnabled());
    const calls = vi.mocked(resampleDataset).mock.calls.length;
    act(() => { seedAnalysisSelection("peaks", "tool-default"); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 500)); });
    expect(vi.mocked(resampleDataset).mock.calls.length).toBe(calls);
    expect(header()).toHaveTextContent("Resample range: X 5 – 14.5");
  });
});
