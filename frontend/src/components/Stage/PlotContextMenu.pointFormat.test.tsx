// Wave 53: right-click a data point > "Format this point…" opens the popup on that SOURCE row; OK writes colour, shape and size with the
// row states as one undo step; the point is still on its row after a sort; the entry is not offered where the plot draws no row states.

import { allMenuLabels, clickMenuItem } from "../../test/contextMenuNav";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";
import { pickIcon } from "../../test/iconSelect";

import PlotContextMenu from "./PlotContextMenu";
import FigureDialogs from "../overlays/figuredialogs/FigureDialogs";
import { sortWorksheetRowsBy } from "../../store/sortRows";
import { warmCellEdit } from "../../store/cellEdit";
import type { PlotPayload } from "../../lib/plotdata";
import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import type { PlotStageActions } from "./usePlotStageActions";

// Pixel = data value (valToPos identity); the plot's origin is client (100, 100).
function fakePlot(ghost?: (number | null)[]): uPlot {
  return {
    over: { getBoundingClientRect: () => ({ left: 100, top: 100, right: 500, bottom: 400 }) },
    data: [[0, 100, 200, 300, 400], [10, 20, 150, 40, 50], ...(ghost ? [ghost] : [])],
    series: [{}, { scale: "y" }, ...(ghost ? [{ scale: "y" }] : [])],
    scales: { x: { min: 0, max: 400 }, y: { min: 0, max: 300 } },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}

const actions = {
  resetView: vi.fn(), smartScale: vi.fn(), savePng: vi.fn(), copyData: vi.fn(), copyFigure: vi.fn(), snapshot: vi.fn(),
} as PlotStageActions;
const ds: Dataset = {
  id: "d", name: "d.csv",
  data: { time: [0, 1, 2, 3, 4], values: [[10], [20], [150], [40], [50]], labels: ["A"], units: [""], metadata: {} },
};
const win = (id: string): PlotWindow => ({
  id, kind: "plot", title: id, datasetId: "d", geometry: { x: 0, y: 0, w: 300, h: 200 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});

function open(x: number, y: number, ghost?: (number | null)[], extra: Partial<PlotPayload> = {}) {
  const payload = {
    data: [[0, 100, 200, 300, 400], [10, 20, 150, 40, 50], ...(ghost ? [ghost] : [])],
    series: [{ label: "A", unit: "" }, ...(ghost ? [{ label: "A (left out)", unit: "", kind: "points", muted: true }] : [])],
    ...extra,
  } as unknown as PlotPayload;
  render(
    <PlotContextMenu
      x={x} y={y} plotRef={{ current: fakePlot(ghost) }} payload={payload} plotted={[0]} hidden={[false]}
      actions={actions} onClose={vi.fn()}
    />,
  );
}

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    datasets: [ds], activeId: "d", selection: null, plotWindows: [win("w1")], focusedWindowId: "w1",
    seriesStyles: {}, seriesLabels: {}, hiddenChannels: [], y2Keys: null, history: [], future: [],
  });
});

beforeAll(async () => { await warmCellEdit(); });

describe("PlotContextMenu: Format this point", () => {
  it("the popup writes colour, shape and size of that row as one undo step, and the point stays on its row through a sort", () => {
    open(300 + 3, 250 - 2); // 3 px off the point at data (200, 150) = row 3 (index 2)
    clickMenuItem("Format this point…");
    expect(useFigureDialog.getState().open).toEqual({ kind: "pointFormat", datasetId: "d", channel: 0, row: 2 });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByLabelText("Own color"));
    fireEvent.change(screen.getByLabelText("Point color"), { target: { value: "#00aa55" } });
    pickIcon("Point shape", "square");
    fireEvent.change(screen.getByLabelText("Point size"), { target: { value: "11" } });
    expect(useApp.getState().datasets[0].rowStyle).toBeUndefined(); // nothing before OK
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    const s = useApp.getState();
    expect(s.datasets[0].rowStyle).toMatchObject({ color: ["", "", "#00aa55", "", ""], marker: ["", "", "square", "", ""], size: ["", "", "11", "", ""] });
    expect(s.seriesStyles[0]?.rowStates).toBe(true);
    expect(s.history).toHaveLength(1);
    sortWorksheetRowsBy("d", [{ col: 0, dir: -1 }]); // A descending: 150 moves to the top
    expect(useApp.getState().datasets[0].data.values[0][0]).toBe(150);
    expect(useApp.getState().datasets[0].rowStyle?.size).toEqual(["11", "", "", "", ""]);
    useApp.getState().undo(); // the sort
    useApp.getState().undo(); // the format: ONE step
    expect(useApp.getState().datasets[0].rowStyle).toBeUndefined();
    expect(useApp.getState().seriesStyles[0]?.rowStates).toBeUndefined();
  });

  it("is not offered on a grouped plot, which draws no row states", () => {
    useApp.setState({ groupKey: 0 });
    open(303, 248);
    expect(allMenuLabels()).toContain("Mask this point (row 3)");
    expect(allMenuLabels().filter((l) => /Format this point/.test(l))).toEqual([]);
  });

  it("Reset this point gives the row back to its curve", () => {
    useApp.setState({ datasets: [{ ...ds, rowStyle: { size: ["", "", "9", "", ""] } }] });
    render(<FigureDialogs />);
    act(() => useFigureDialog.setState({ open: { kind: "pointFormat", datasetId: "d", channel: 0, row: 2 } }));
    expect((screen.getByLabelText("Point size") as HTMLInputElement).value).toBe("9");
    fireEvent.click(screen.getByRole("button", { name: "Reset this point" }));
    expect(useApp.getState().datasets[0].rowStyle).toBeUndefined();
  });
});
