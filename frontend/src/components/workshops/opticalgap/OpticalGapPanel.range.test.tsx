// Optical gap on a subset range (range-domain, owner decisions 2026-11-29). Through the window's own
// controls; the spectrum the Tauc request carries is compared with the subset in the shared fixture,
// where tests/test_range_domain_numpy.py pins numpy's polyfit gap on exactly those rows.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fixture from "../../../../../tests/fixtures/wire/range_domain.json";
import type { TaucResult } from "../../../lib/api/analysisExtras";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useToolReopen } from "../../../store/toolReopen";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import OpticalGapPanel from "./OpticalGapPanel";

const { taucMock } = vi.hoisted(() => ({ taucMock: vi.fn() }));
vi.mock("../../../lib/api/analysisExtras", () => ({ taucFit: taucMock }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));

const T = fixture.tauc;
const RESULT = {
  kind: "direct", label: "Direct allowed", gamma: 2, eg: 3, eg_se: 0.01, eg_se_fit: 0.01, eg_window_sd: null, eg_lcl: 2.9, eg_ucl: 3.1, level: 0.95,
  slope: 1, intercept: -3, r2: 0.999, n_fit: 5, e_min: 3.1, e_max: 3.4, auto_window: false,
  energy: [3.1], tauc: [1], alpha: [1], fit_energy: [3.1], fit_tauc: [1],
} as TaucResult;

const header = () => screen.getByTestId("optical-gap-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const sent = () => taucMock.mock.calls.at(-1)![0] as { x: number[]; y: number[]; e_min?: number };
const first = T.subsetRows[0]!;
const last = T.subsetRows.at(-1)!;

async function shown() {
  render(<OpticalGapPanel />);
  await waitFor(() => expect(screen.getByLabelText("X quantity")).toHaveValue("eV"));
  type("Fit range minimum (eV)", String(T.window[0]));
  type("Fit range maximum (eV)", String(T.window[1]));
}
const fit = () => fireEvent.click(screen.getByRole("button", { name: "Fit gap" }));

beforeEach(() => {
  vi.clearAllMocks();
  taucMock.mockResolvedValue(RESULT);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [{ id: "a", name: "abs", data: { time: T.x, values: T.y.map((v) => [v]), labels: ["alpha"], units: ["1/cm"], metadata: { x_column_name: "Energy", x_column_unit: "eV" } } }],
    activeId: "a", xKey: null, yKeys: null, seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, status: "",
  });
});

describe("Optical gap over a chosen range", () => {
  it("fits the whole spectrum until a range is set", async () => {
    await shown();
    expect(header()).toHaveTextContent("Optical gap range: all data");
    fit();
    await screen.findByText(/Eg = /);
    expect(sent().x).toEqual(T.x);
  });

  it("a typed X range sends exactly the fixture's subset", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "2.6");
    type("X to", "3.8");
    fit();
    await screen.findByText(/Eg = /);
    expect(sent()).toMatchObject({ x: T.subsetX, y: T.subsetY, e_min: T.window[0] });
    expect(header()).toHaveTextContent("Optical gap range: X 2.6 – 3.8 (typed)");
  });

  it("a typed row range sends exactly those rows", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", String(first + 1));
    type("Row to", String(last + 1));
    fit();
    await screen.findByText(/Eg = /);
    expect(sent()).toMatchObject({ x: T.subsetX, y: T.subsetY });
  });

  it("a drag across the main plot fills the X boxes and is what is fitted", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [3.8, 2.6] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(2.6);
    fit();
    await screen.findByText(/Eg = /);
    expect(sent().x).toEqual(T.subsetX);
  });

  it("refuses a range with too few points, with the reason, and sends nothing", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "3.1");
    type("X to", "3.12");
    fit();
    await screen.findByText(/The optical gap range holds 1 point, fewer than the 3 the analysis needs/);
    expect(taucMock).not.toHaveBeenCalled();
  });

  it("an unfocused window keeps its range and result, nothing reruns, and a refit still reads the subset", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "2.6");
    type("X to", "3.8");
    fit();
    await screen.findByText(/Eg = /);
    act(() => { seedAnalysisSelection("curvefit", "tool-default"); }); // another tool takes the shared slot
    expect(header()).toHaveTextContent("Optical gap range: X 2.6 – 3.8");
    expect(screen.getByText(/Eg = /)).toBeInTheDocument();
    expect(taucMock).toHaveBeenCalledTimes(1);
    fit();
    await waitFor(() => expect(taucMock.mock.calls.length).toBe(2));
    expect(sent().x).toEqual(T.subsetX);
  });

  it("the committed Tauc data records the range it was fitted on", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "2.6");
    type("X to", "3.8");
    fit();
    await screen.findByText(/Eg = /);
    fireEvent.click(screen.getByRole("button", { name: /Add Tauc data as dataset/ }));
    const out = useApp.getState().analysisResults.at(-1)!;
    expect(JSON.stringify(out)).toContain('"fitRange"');
    expect(JSON.stringify(out)).toContain("2.6");
  });

  const reopen = (fitRange: Record<string, number[]>) => useToolReopen.getState().start("optical-gap", {
    resultId: "r1", resultName: "Tauc", sourceId: "a", sourceIds: ["a"], outputId: null, outputName: null,
    seed: { xCol: -1, yCol: 0, xUnit: "eV", signal: "alpha", percent: false, thickness: "", kind: "direct", eMin: String(T.window[0]), eMax: String(T.window[1]), fitRange },
    extra: null, notice: null, replaceBlocked: null,
  });

  it("Open in Optical gap on a ranged result reopens on its recorded range", async () => {
    reopen({ x: [2.6, 3.8] });
    render(<OpticalGapPanel />);
    await waitFor(() => expect(header()).toHaveTextContent("Optical gap range: X 2.6 – 3.8"));
    fit();
    await screen.findByText(/Eg = /);
    expect(sent().x).toEqual(T.subsetX);
  });

  it("a recorded row range that no longer fits the worksheet is refused with the reason, never widened", async () => {
    reopen({ rows: [70, 200] });
    render(<OpticalGapPanel />);
    await waitFor(() => expect(header()).toHaveTextContent("rows 71 – 201"));
    fit();
    await waitFor(() => expect(document.body.textContent).toMatch(/is beyond the worksheet's 81 rows/));
    expect(taucMock).not.toHaveBeenCalled();
  });

  it("a drag is enabled when the graph's X is the spectrum's X, and the typed boxes name the column", async () => {
    await shown();
    fireEvent.click(header());
    expect(screen.getByRole("button", { name: "Drag on plot" })).toBeEnabled();
    expect(screen.getByText("X (Energy) From")).toBeInTheDocument();
  });

  it("fails closed when the graph's X is another column: drag, visible range and offers are off, with the reason", async () => {
    useApp.setState({ xKey: 0, xLim: [2.6, 3.8] });
    await shown();
    fireEvent.click(header());
    const why = "the graph's X is alpha, this tool reads Energy";
    expect(screen.getByRole("button", { name: "Drag on plot" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Drag on plot" })).toHaveAttribute("title", why);
    expect(screen.getByRole("button", { name: "Use visible range" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Use visible range" })).toHaveAttribute("title", why);
    // A typed X range still works, on the spectrum's own X.
    type("X from", "2.6");
    type("X to", "3.8");
    fit();
    await screen.findByText(/Eg = /);
    expect(sent().x).toEqual(T.subsetX);
  });

  it("draws no edge lines while the graph's X is another column, and says the range in the header", async () => {
    useApp.setState({ xKey: 0 });
    await shown();
    fireEvent.click(header());
    type("X from", "2.6");
    type("X to", "3.8");
    expect(header()).toHaveTextContent("Optical gap range: X 2.6 – 3.8");
    expect(useRangeEdges.getState().byTool["optical-gap"]).toBeUndefined();
  });

  it("draws them when the graph's X is the spectrum's X", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "2.6");
    type("X to", "3.8");
    expect(useRangeEdges.getState().byTool["optical-gap"]?.lines.map((l) => l.value)).toEqual([2.6, 3.8]);
  });
});
