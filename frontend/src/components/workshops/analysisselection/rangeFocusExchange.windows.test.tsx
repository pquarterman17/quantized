// Two shared-range rules found by acceptance pass 21, pinned through the real windows.
//  1. The edge lines follow the FOCUSED tool in both layouts: the classic frame carries data-tool-window, the windowed
//     layout's frame data-wl-window="tool:<id>"; a click in either one makes that tool the focused one.
//  2. With Exchange X-Y on, the graph's horizontal axis shows a Y column: every tool's drag, "Use visible range" and
//     offers are disabled by the section itself (the reason names the column), and no edge lines are drawn.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { createPortal } from "react-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { t1r1t2r2 } from "../../../test/ownXFixture";
import type { Dataset } from "../../../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import ToolWindowFrame from "../../overlays/ToolWindowFrame";
import BaselinePanel from "../baseline/BaselinePanel";
import CurveFitPanel from "../curvefit/CurveFitPanel";
import CurveMeasurePanel from "../curvemeasure/CurveMeasurePanel";
import PeaksPanel from "../peaks/PeaksPanel";
import PeakWizardPanel from "../peakwizard/PeakWizardPanel";
import SignalProcessingPanel from "../signalprocessing/SignalProcessingPanel";
import LayoutWindowFrame from "../windowlayout/LayoutWindowFrame";
import AnalysisRangeSection from "./AnalysisRangeSection";

// uPlot reads matchMedia when it is first imported (the layout frame pulls it in).
vi.hoisted(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }),
  });
});

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  applyCorrections: vi.fn(), fetchBookData: vi.fn(), reportEmit: vi.fn(), fitModel: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn().mockResolvedValue({ p0: [1, 0] }),
  listFitModels: vi.fn().mockResolvedValue({ models: [{ name: "Linear", category: "Linear", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }] }),
  bootstrapFit: vi.fn(),
}));
vi.mock("../../../lib/api/baseline", () => ({
  baselineALS: vi.fn(), baselineAnchor: vi.fn(), baselineEstimate: vi.fn(), baselineModPoly: vi.fn(),
  baselineRegion: vi.fn(), baselineRollingBall: vi.fn(), baselineShirley: vi.fn(), baselineXrdLowAngle: vi.fn(),
}));
vi.mock("../../../lib/api/curveMeasure", () => ({ measureIntersect: vi.fn(), measureLevelCrossings: vi.fn(), measureStepTime: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/peaks")>()),
  findPeaks: vi.fn().mockResolvedValue({ peaks: [], background: [] }), fitMultiPeak: vi.fn(), fitPeak: vi.fn(),
}));

const DS: Dataset = t1r1t2r2();
const focused = () => useRangeEdges.getState().focused;

beforeEach(() => {
  localStorage.clear();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [DS], activeId: "own", status: "", baselineOverlay: null, baselineAnchorEdit: null, exchangeXY: false,
    plotTool: "pointer", regionPicked: null, xKey: null, yKeys: [0], seriesOrder: null, xLim: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
    baselineOpen: true, peakWizardOpen: true, peaksOpen: true, curveFitOpen: true, analysisResults: [],
  });
});

/** Two tools with their own ranges (Peaks at X 1-2, Baseline at X 3-4), each inside `frame(id)`. */
function twoTools(frame: (id: string, body: ReactElement) => ReactElement) {
  seedAnalysisSelection("peaks", "tool-default");
  seedAnalysisSelection("baseline", "tool-default");
  const set = useAnalysisSelection.getState().updateItem;
  act(() => {
    set("own", { range: { lo: 1, hi: 2, source: "typed" } }, "peaks");
    set("own", { range: { lo: 3, hi: 4, source: "typed" } }, "baseline");
  });
  return render(<>
    {frame("peaks", <AnalysisRangeSection toolId="peaks" active={DS} noun="Peak range" testId="peaks-range" />)}
    {frame("baseline", <AnalysisRangeSection toolId="baseline" active={DS} noun="Baseline range" testId="baseline-range" />)}
  </>);
}

describe("edge lines follow focus", () => {
  it("in the classic layout, through the real ToolWindowFrame", () => {
    twoTools((id, body) => <ToolWindowFrame id={id} title={id}>{body}</ToolWindowFrame>);
    expect(focused()).toBe("baseline"); // the newest window
    fireEvent.mouseDown(screen.getByTestId("peaks-range"));
    expect(focused()).toBe("peaks");
    fireEvent.mouseDown(screen.getByTestId("baseline-range"));
    expect(focused()).toBe("baseline");
  });

  it("in the windowed layout, through the real LayoutWindowFrame", () => {
    const view = render(<>
      <LayoutWindowFrame refId="tool:peaks" slot="bottom" title="Peaks" />
      <LayoutWindowFrame refId="tool:baseline" slot="bottom" title="Baseline" />
    </>);
    const frame = (id: string) => view.container.querySelector<HTMLElement>(`[data-wl-window="tool:${id}"]`)!;
    expect(frame("peaks")).toBeTruthy();
    twoTools((id, body) => createPortal(body, frame(id)));
    expect(focused()).toBe("baseline");
    fireEvent.mouseDown(screen.getByTestId("peaks-range"));
    expect(focused()).toBe("peaks");
    fireEvent.focusIn(within(frame("baseline")).getByTestId("baseline-range"));
    expect(focused()).toBe("baseline");
  });
});

describe("Exchange X-Y", () => {
  const drag = () => screen.getByRole("button", { name: "Drag on plot" });
  const reason = /graph's horizontal axis shows R1 \(Exchange X and Y axes\)/;

  async function refused(testId: string) {
    await screen.findByTestId(testId);
    fireEvent.click(screen.getByTestId(testId));
    expect(drag()).toBeEnabled();
    act(() => { useApp.setState({ exchangeXY: true }); });
    expect(drag()).toBeDisabled();
    expect(drag()).toHaveAttribute("title", expect.stringMatching(reason));
    // Pass 22, U3: the reason is also visible text beside the disabled controls, not only a tooltip.
    expect(screen.getByText(/Drag on plot and Use visible range are off:/)).toHaveTextContent(reason);
    expect(screen.getByRole("button", { name: "Use visible range" })).toBeDisabled();
    fireEvent.click(drag()); // a horizontal drag cannot even be armed
    expect(useApp.getState().plotTool).toBe("pointer");
    // A typed range still works, and draws no edge lines (they would sit on the Y axis).
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: "3" } });
    expect(Object.keys(useRangeEdges.getState().byTool)).toEqual([]);
    act(() => { useApp.setState({ exchangeXY: false }); });
    expect(drag()).toBeEnabled();
    expect(screen.queryByText(/Drag on plot and Use visible range are off:/)).toBeNull();
    cleanup();
  }

  it("Baseline", async () => { render(<BaselinePanel />); await refused("baseline-range"); });
  it("Peaks", async () => { render(<PeaksPanel />); await refused("peaks-range"); });
  it("Curve Fit", async () => { render(<CurveFitPanel />); await refused("cf-fit-range"); });
  it("Crossings and rise time", async () => { render(<CurveMeasurePanel />); await refused("curve-measure-range"); });
  it("the Peak analyzer", async () => { render(<PeakWizardPanel />); await refused("peakwizard-range"); });
  it("Signal processing is unchanged: still refused, now by the section's own rule", async () => {
    render(<SignalProcessingPanel />);
    await refused("signal-range");
  });
});
