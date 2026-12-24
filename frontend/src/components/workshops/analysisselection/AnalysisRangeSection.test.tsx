// The shared range section, through two tool windows and a tool with no X role
// (range-core, owner decisions 2, 5 and 7).

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { setRangeLive } from "../../../store/rangeDragLive";
import { useApp } from "../../../store/useApp";
import AnalysisRangeSection from "./AnalysisRangeSection";
import { resetRangeEdges } from "./rangeEdgeLines";

const T = Array.from({ length: 30 }, (_, i) => i);
const DS: Dataset = { id: "d1", name: "a", data: { time: T, values: T.map((x) => [x * 2]), labels: ["y"], units: [""], metadata: {} } };

function Windows({ rowsOnlyBeta = false }: { rowsOnlyBeta?: boolean }) {
  return (
    <>
      <div data-tool-window="alpha" data-testid="win-alpha"><AnalysisRangeSection toolId="alpha" active={DS} noun="Alpha range" /></div>
      <div data-tool-window="beta" data-testid="win-beta"><AnalysisRangeSection toolId="beta" active={DS} noun="Beta range" rowsOnly={rowsOnlyBeta} /></div>
    </>
  );
}

beforeEach(() => {
  resetRangeEdges();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({ datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], selection: null, xLim: null, plotTool: "pointer", regionPicked: null, qfitRoi: null, qfitRoiFor: null, integral: null });
  seedAnalysisSelection("alpha", "tool-default");
  seedAnalysisSelection("beta", "tool-default"); // alpha is now parked behind beta
});

const win = (id: string) => within(screen.getByTestId(`win-${id}`));
/** A real click in a window: mouse down first (the focus), then the click. */
const click = (id: string, text: RegExp) => {
  fireEvent.mouseDown(screen.getByTestId(`win-${id}`));
  fireEvent.click(win(id).getByText(text));
};
const typeIn = (id: string, name: string, value: string) => fireEvent.change(win(id).getByLabelText(name), { target: { value } });

describe("two range tools open at once", () => {
  it("each keeps its own range, and the edge lines follow the focused window", () => {
    render(<Windows />);
    click("alpha", /Alpha range/);
    typeIn("alpha", "X from", "5");
    typeIn("alpha", "X to", "10");
    click("beta", /Beta range/);
    typeIn("beta", "X from", "15");
    typeIn("beta", "X to", "25");
    // Beta was set while focused; Alpha kept its own range while parked behind it.
    expect(win("alpha").getByText(/Alpha range: X 5 – 10/)).toBeTruthy();
    expect(win("beta").getByText(/Beta range: X 15 – 25/)).toBeTruthy();
    expect(useRangeEdges.getState().focused).toBe("beta");
    expect(useRangeEdges.getState().byTool.beta!.lines.map((l) => l.value)).toEqual([15, 25]);
    // Clicking in Alpha's window switches the lines (and the shared selection) to Alpha.
    fireEvent.mouseDown(screen.getByTestId("win-alpha"));
    expect(useRangeEdges.getState().focused).toBe("alpha");
    expect(useRangeEdges.getState().byTool.alpha!.lines.map((l) => l.value)).toEqual([5, 10]);
    expect(useAnalysisSelection.getState().toolId).toBe("alpha");
    expect(toolSelectionOf(useAnalysisSelection.getState(), "beta")!.items[0]!.range).toMatchObject({ lo: 15, hi: 25 });
  });

  it("an edit aimed at a window that is not the owner changes its own selection only", () => {
    render(<Windows />);
    useAnalysisSelection.getState().updateItem("d1", { range: { lo: 2, hi: 4, source: "typed" } }, "alpha");
    const s = useAnalysisSelection.getState();
    expect(s.toolId).toBe("beta");
    expect(toolSelectionOf(s, "alpha")!.items[0]!.range).toMatchObject({ lo: 2, hi: 4 });
    expect(toolSelectionOf(s, "beta")!.items[0]!.range).toBeNull();
  });
});

describe("an open-ended X range", () => {
  it("a lower limit alone runs to the last row, an upper limit alone from the first, and the hint says so", () => {
    render(<Windows />);
    click("alpha", /Alpha range/);
    expect(win("alpha").getByText(/Leave an end empty/)).toBeTruthy();
    typeIn("alpha", "X from", "5");
    expect(toolSelectionOf(useAnalysisSelection.getState(), "alpha")!.items[0]!.range).toMatchObject({ lo: 5, hi: 29 });
    typeIn("alpha", "X from", "");
    typeIn("alpha", "X to", "12");
    expect(toolSelectionOf(useAnalysisSelection.getState(), "alpha")!.items[0]!.range).toMatchObject({ lo: 0, hi: 12 });
    // the empty end stays empty in its box, so emptying the other one too is "whole data" again
    expect((win("alpha").getByLabelText("X from") as HTMLInputElement).value).toBe("");
    typeIn("alpha", "X to", "");
    expect(toolSelectionOf(useAnalysisSelection.getState(), "alpha")!.items[0]!.range).toBeNull();
  });
});

describe("a tool with no X role", () => {
  it("offers Rows only: no X switch, no drag, and the rows narrow the selection", () => {
    render(<Windows rowsOnlyBeta />);
    click("beta", /Beta range/);
    expect(win("beta").queryByRole("button", { name: "X values" })).toBeNull();
    expect(win("beta").queryByRole("button", { name: "Drag on plot" })).toBeNull();
    expect(win("beta").queryByRole("button", { name: "Use visible range" })).toBeNull();
    typeIn("beta", "Row from", "3");
    typeIn("beta", "Row to", "9");
    expect(win("beta").getByText(/Beta range: rows 3 – 9/)).toBeTruthy();
    expect(useAnalysisSelection.getState().selection!.items[0]!.rowRange).toEqual({ from: 2, to: 8 });
    expect(useRangeEdges.getState().byTool.beta).toBeUndefined(); // no X role, so no edge lines
  });
});

describe("a range handle dragged on the plot", () => {
  it("moves the section's title with it, without writing the range or moving the edge lines, and the stored range returns after", () => {
    render(<Windows />);
    click("alpha", /Alpha range/);
    typeIn("alpha", "X from", "5");
    typeIn("alpha", "X to", "10");
    const lines = useRangeEdges.getState().byTool.alpha!.lines;
    act(() => setRangeLive({ toolId: "alpha", lo: 6, hi: 12 }));
    expect(win("alpha").getByText(/Alpha range: X 6 – 12 \(typed\)/)).toBeTruthy();
    expect(win("beta").queryByText(/X 6 – 12/)).toBeNull();
    expect(toolSelectionOf(useAnalysisSelection.getState(), "alpha")!.items[0].range).toMatchObject({ lo: 5, hi: 10 }); // written on release only
    expect(useRangeEdges.getState().byTool.alpha!.lines).toBe(lines); // nothing on the plot rebuilds per move
    act(() => setRangeLive(null));
    expect(win("alpha").getByText(/Alpha range: X 5 – 10 \(typed\)/)).toBeTruthy();
  });
});

describe("Drag on plot takes only its own drag", () => {
  it("a drag nobody took earlier is not applied when a tool arms", () => {
    useApp.setState({ regionPicked: { x: [3, 8] } }); // the region tool, used with no listener open
    render(<Windows />);
    click("alpha", /Alpha range/);
    click("alpha", /Drag on plot/);
    expect(toolSelectionOf(useAnalysisSelection.getState(), "alpha")!.items[0]!.range).toBeNull();
    expect(win("alpha").getByRole("status")).toBeTruthy(); // still waiting for the drag
    act(() => useApp.getState().setRegionPicked({ x: [10, 12] }));
    expect(toolSelectionOf(useAnalysisSelection.getState(), "alpha")!.items[0]!.range).toMatchObject({ lo: 10, hi: 12 });
  });

  it("closing the window while armed leaves the region tool", () => {
    const { unmount } = render(<Windows />);
    click("alpha", /Alpha range/);
    click("alpha", /Drag on plot/);
    expect(useApp.getState().plotTool).toBe("region");
    unmount();
    expect(useApp.getState().plotTool).toBe("zoom");
  });
});
