// The plotted-row marker: a glyph with a name, following the focused graph.

import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import PlottedMark from "./PlottedMark";
import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";

const ds = (id: string, linked?: string[]): Dataset => ({
  id,
  name: id,
  data: { time: [0], values: [[1]], labels: ["Y"], units: [""], metadata: {} },
  ...(linked ? { linkedCurves: linked.map((datasetId) => ({ datasetId, xKey: null, yKey: 0, label: datasetId, labelFrom: "nameCol" as const })) } : {}),
});
const win = (id: string, datasetId: string): PlotWindow => ({
  id, kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 1, h: 1 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const mark = (id: string) => render(<PlottedMark ids={() => [id]} />);
const marked = () => screen.queryByRole("img", { name: "Plotted in the current graph" });

beforeEach(() => {
  useApp.setState({ datasets: [ds("a"), ds("b"), ds("g", ["b"])], activeId: "a", plotWindows: [], focusedWindowId: null });
});

describe("PlottedMark", () => {
  it("marks the plotted dataset with a glyph, not colour, and follows the focused window", () => {
    mark("a");
    expect(marked()).toHaveTextContent("◉");
    act(() => useApp.setState({ plotWindows: [win("w1", "b"), win("w2", "a")], focusedWindowId: "w1" }));
    expect(marked()).toBeNull();
    act(() => useApp.setState({ focusedWindowId: "w2" }));
    expect(marked()).not.toBeNull();
  });

  it("marks every source of a live graph", () => {
    useApp.setState({ activeId: "g" });
    mark("b");
    expect(marked()).not.toBeNull();
  });
});
