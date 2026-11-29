// A range tool's range lasts only while the tool is open, however its window closes: every close path unmounts the
// panel (the title-bar close, the menu or palette toggle, Escape, the layout), so the slot is cleared when the last
// mounted user of the tool unmounts. A remount in the same commit (StrictMode) keeps it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { t1r1t2r2 } from "../../../test/ownXFixture";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import BaselinePanel from "../baseline/BaselinePanel";

vi.mock("../../../lib/api", () => ({ applyCorrections: vi.fn(), fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/baseline", () => ({
  baselineALS: vi.fn(), baselineAnchor: vi.fn(), baselineEstimate: vi.fn(), baselineModPoly: vi.fn(),
  baselineRegion: vi.fn(), baselineRollingBall: vi.fn(), baselineShirley: vi.fn(), baselineXrdLowAngle: vi.fn(),
}));

const slot = () => toolSelectionOf(useAnalysisSelection.getState(), "baseline");
const flush = () => act(async () => { await Promise.resolve(); });

beforeEach(() => {
  localStorage.clear();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({
    datasets: [t1r1t2r2()], activeId: "own", status: "", baselineOverlay: null, baselineAnchorEdit: null, exchangeXY: false,
    plotTool: "pointer", regionPicked: null, xKey: null, yKeys: [0], seriesOrder: null, xLim: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, baselineOpen: true, analysisResults: [],
  });
});

describe("closing a range tool by any path", () => {
  it("an unmount (not the title-bar close) clears the slot, so the next open starts on the whole data", async () => {
    render(<BaselinePanel />);
    fireEvent.click(await screen.findByTestId("baseline-range"));
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: "3" } });
    expect(slot()?.items[0]?.range).toMatchObject({ lo: 1, hi: 3 });
    cleanup(); // the window is closed some other way: its panel unmounts
    await flush();
    expect(slot()).toBeNull();
    render(<BaselinePanel />);
    expect(await screen.findByTestId("baseline-range")).toHaveTextContent("Baseline range: all data");
  });

  it("a remount in the same commit keeps a handoff's range (StrictMode, a window re-parented)", async () => {
    seedAnalysisSelection("baseline", "result-rerun");
    useAnalysisSelection.getState().updateItem("own", { range: { lo: 2, hi: 4, source: "typed" } }, "baseline");
    render(<StrictMode><BaselinePanel /></StrictMode>);
    await screen.findByTestId("baseline-range");
    await flush();
    expect(slot()?.items[0]?.range).toMatchObject({ lo: 2, hi: 4 });
    expect(screen.getByTestId("baseline-range")).toHaveTextContent("X 2 – 4");
  });

  it("only a range tool's slot is cleared", async () => {
    seedAnalysisSelection("curve-fit-like-tool", "tool-default");
    render(<BaselinePanel />);
    await screen.findByTestId("baseline-range");
    cleanup();
    await flush();
    expect(toolSelectionOf(useAnalysisSelection.getState(), "curve-fit-like-tool")).not.toBeNull();
  });
});
