// A drag on the plot and "Use visible range" are values of the PLOT's X column. Where a tool reads another X
// (a secondary-X curve, the measurement's own X pick) they are off, with the reason naming both columns, and a
// typed X range names the tool's X column (range-peaks, coordinator review 2026-11-29). Where the columns agree
// they stay on.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { t1r1t2r2 } from "../../../test/ownXFixture";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import BaselinePanel from "../baseline/BaselinePanel";
import CurveMeasurePanel from "../curvemeasure/CurveMeasurePanel";
import PeakWizardPanel from "../peakwizard/PeakWizardPanel";

vi.mock("../../../lib/api", () => ({ applyCorrections: vi.fn(), fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/baseline", () => ({
  baselineALS: vi.fn(), baselineAnchor: vi.fn(), baselineEstimate: vi.fn(), baselineModPoly: vi.fn(),
  baselineRegion: vi.fn(), baselineRollingBall: vi.fn(), baselineShirley: vi.fn(), baselineXrdLowAngle: vi.fn(),
}));
vi.mock("../../../lib/api/curveMeasure", () => ({ measureIntersect: vi.fn(), measureLevelCrossings: vi.fn(), measureStepTime: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/peaks")>()),
  findPeaks: vi.fn().mockResolvedValue({ peaks: [], background: [] }),
}));

beforeEach(() => {
  localStorage.clear();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [t1r1t2r2()], activeId: "own", status: "", baselineOverlay: null, baselineAnchorEdit: null,
    plotTool: "pointer", regionPicked: null, xKey: null, yKeys: [2], seriesOrder: null, xLim: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
    baselineOpen: true, peakWizardOpen: true, analysisResults: [],
  });
});

const open = (id: string) => fireEvent.click(screen.getByTestId(id));
const drag = () => screen.getByRole("button", { name: "Drag on plot" });
const visible = () => screen.getByRole("button", { name: "Use visible range" });

describe("tools that read another X than the graph shows", () => {
  it("Baseline on R2 (which reads T2) while the graph's X is T1: drag and visible range are off, naming both", async () => {
    render(<BaselinePanel />);
    await screen.findByTestId("baseline-range");
    open("baseline-range");
    expect(drag()).toBeDisabled();
    expect(visible()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/the graph's X is T1, this tool reads T2/));
    expect(screen.getByLabelText("X from").closest("div")).toHaveTextContent("X (T2)");
    // A typed X range still works, and draws no edge lines (they would sit on the wrong axis).
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: "30" } });
    expect(screen.getByTestId("baseline-range")).toHaveTextContent("X 10 – 30");
    expect(useRangeEdges.getState().byTool.baseline).toBeUndefined();
  });

  it("Baseline on a curve that reads the graph's own X keeps the drag", async () => {
    useApp.setState({ yKeys: [0] }); // R1 reads T1, the plot's X
    render(<BaselinePanel />);
    await screen.findByTestId("baseline-range");
    open("baseline-range");
    expect(drag()).toBeEnabled();
  });

  it("the Peak analyzer on R2 (T2) against the graph's T1: drag and visible range are off, naming both", async () => {
    render(<PeakWizardPanel />);
    await screen.findByTestId("peakwizard-range");
    open("peakwizard-range");
    expect(drag()).toBeDisabled();
    expect(visible()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/the graph's X is T1, this tool reads T2/));
    cleanup();
    useApp.setState({ yKeys: [0] });
    render(<PeakWizardPanel />);
    await screen.findByTestId("peakwizard-range");
    open("peakwizard-range");
    expect(drag()).toBeEnabled();
  });

  it("Crossings and rise time: picking another X column than the graph's turns the drag off; the graph's own X keeps it", async () => {
    render(<CurveMeasurePanel />);
    await screen.findByTestId("curve-measure-range");
    open("curve-measure-range");
    expect(drag()).toBeEnabled(); // X axis (the plot's X) is the default pick
    fireEvent.change(screen.getByLabelText("X column"), { target: { value: "1" } }); // T2
    expect(drag()).toBeDisabled();
    expect(visible()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(/the graph's X is T1, this tool reads T2/));
    expect(screen.getByLabelText("X from").closest("div")).toHaveTextContent("X (T2)");
  });
});
