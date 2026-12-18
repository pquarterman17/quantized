// A docked plot tile takes graph data dropped on it whether or not it has the focus
// (a floating window's frame always did): the "+ Add as curves" tint, then the drop adds.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { COLUMN_DND, DATASET_DND } from "../../Library/dnd";
import { AxisZoneBands } from "../../Stage/AxisZoneBands";
import { useDockedGraphDrop } from "./useDockedGraphDrop";

const sheet = (id: string, labels = ["Y"]): Dataset => ({
  id, name: `S${id}`, data: { time: [0, 1], values: [[1, 2], [2, 3]].map((r) => r.slice(0, labels.length)), labels, units: labels.map(() => ""), metadata: {} },
});
const win = (id: string, datasetId: string): PlotWindow => ({
  id, kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const st = () => useApp.getState();

function Tile({ id, focused }: { id: string; focused: boolean }) {
  const w = useApp((s) => s.plotWindows.find((x) => x.id === id));
  const drop = useDockedGraphDrop(w, focused);
  return (
    <div data-testid={id} {...drop.props}>
      body
      {drop.bands && <div data-testid={`bands-${id}`} data-zone={drop.bands.zone ?? "none"}><AxisZoneBands zone={drop.bands.zone} turned={drop.turned} /></div>}
      {drop.adding && <div>+ Add as curves</div>}
    </div>
  );
}

function drag(el: Element, kind: "dragover" | "drop", types: string[], data: Record<string, string>, at?: { x: number; y: number }) {
  const e = new Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", { value: { types, getData: (t: string) => data[t] ?? "", setData: () => {}, files: [] } });
  if (at) Object.defineProperties(e, { clientX: { value: at.x }, clientY: { value: at.y } });
  fireEvent(el, e);
}

beforeEach(() => {
  useApp.setState({
    ...defaultPlotView(),
    datasets: [sheet("a"), sheet("b"), sheet("c", ["P", "Q"])],
    activeId: "a", plotWindows: [win("w1", "a"), win("w2", "b")], focusedWindowId: "w1", history: [], future: [],
  });
});

describe("a docked plot tile as a drop target", () => {
  it("an UNFOCUSED tile shows the add tint for a Library dataset, then focuses itself and adds it", async () => {
    render(<Tile id="w2" focused={false} />);
    const tile = screen.getByTestId("w2");
    drag(tile, "dragover", [DATASET_DND], { [DATASET_DND]: "a" });
    expect(screen.getByText("+ Add as curves")).toBeInTheDocument();
    drag(tile, "drop", [DATASET_DND], { [DATASET_DND]: "a" });
    expect(screen.queryByText("+ Add as curves")).toBeNull();
    expect(st().focusedWindowId).toBe("w2");
    await waitFor(() => expect(st().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((c) => c.datasetId)).toEqual(["b", "a"]));
    expect(st().plotWindows.find((w) => w.id === "w1")?.datasetId).toBe("a"); // the other tile is untouched
  });
  it("an unfocused tile takes worksheet columns too", async () => {
    render(<Tile id="w2" focused={false} />);
    drag(screen.getByTestId("w2"), "drop", [COLUMN_DND], { [COLUMN_DND]: JSON.stringify({ datasetId: "c", cols: [1] }) });
    await waitFor(() => expect(st().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((c) => [c.datasetId, c.yKey])).toEqual([["b", 0], ["c", 1]]));
    expect(st().plotWindows.find((w) => w.id === "w1")?.datasetId).toBe("a");
  });
  it("the FOCUSED tile leaves Library and column drags to its stage (which has the axis bands)", () => {
    render(<Tile id="w1" focused />);
    drag(screen.getByTestId("w1"), "dragover", [DATASET_DND], { [DATASET_DND]: "b" });
    expect(screen.queryByText("+ Add as curves")).toBeNull();
  });
  it("any tile takes OS files (the stage does not), and dragend clears the tint", () => {
    render(<Tile id="w1" focused />);
    drag(screen.getByTestId("w1"), "dragover", ["Files"], {});
    expect(screen.getByText("+ Add as curves")).toBeInTheDocument();
    act(() => void document.body.dispatchEvent(new Event("dragend", { bubbles: true })));
    expect(screen.queryByText("+ Add as curves")).toBeNull();
  });
  it("a drag it does not understand is ignored", () => {
    render(<Tile id="w2" focused={false} />);
    drag(screen.getByTestId("w2"), "dragover", ["text/plain"], {});
    expect(screen.queryByText("+ Add as curves")).toBeNull();
  });
});

describe("an unfocused docked tile offers the axis bands for a dragged column", () => {
  // The tile body is 400 x 300 at the origin: the left / right bands are the outer 16 %, the bottom one the lower 22 %.
  const colour = (id: string, cols: number[]) => ({ [COLUMN_DND]: JSON.stringify({ datasetId: id, cols }) });
  const mount = (focused = false) => {
    render(<Tile id="w3" focused={focused} />);
    const tile = screen.getByTestId("w3");
    tile.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
    return tile;
  };
  beforeEach(() => {
    useApp.setState({ plotWindows: [win("w1", "a"), win("w3", "c")], focusedWindowId: "w1", activeId: "a" });
  });

  it("shows the band under the pointer, and the plain add tint only in the middle", () => {
    const tile = mount();
    drag(tile, "dragover", [COLUMN_DND], colour("c", [1]), { x: 390, y: 100 });
    expect(screen.getByTestId("bands-w3").dataset.zone).toBe("y2");
    expect(screen.queryByText("+ Add as curves")).toBeNull();
    drag(tile, "dragover", [COLUMN_DND], colour("c", [1]), { x: 5, y: 100 });
    expect(screen.getByTestId("bands-w3").dataset.zone).toBe("y");
    drag(tile, "dragover", [COLUMN_DND], colour("c", [1]), { x: 200, y: 290 });
    expect(screen.getByTestId("bands-w3").dataset.zone).toBe("x");
    drag(tile, "dragover", [COLUMN_DND], colour("c", [1]), { x: 200, y: 100 });
    expect(screen.getByTestId("bands-w3").dataset.zone).toBe("none");
    expect(screen.getByText("+ Add as curves")).toBeInTheDocument();
    act(() => void document.body.dispatchEvent(new Event("dragend", { bubbles: true })));
    expect(screen.queryByTestId("bands-w3")).toBeNull();
  });
  it("a Library dataset has no bands (it adds curves)", () => {
    const tile = mount();
    drag(tile, "dragover", [DATASET_DND], { [DATASET_DND]: "a" }, { x: 390, y: 100 });
    expect(screen.queryByTestId("bands-w3")).toBeNull();
  });
  it("dropped on the right band, the column joins that unfocused graph on Y2; undo takes it off", async () => {
    const tile = mount();
    drag(tile, "drop", [COLUMN_DND], colour("a", [0]), { x: 390, y: 100 });
    await waitFor(() => expect(st().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((c) => [c.datasetId, c.yKey])).toEqual([["c", 0], ["c", 1], ["a", 0]]));
    expect(st().focusedWindowId).toBe("w3");
    expect(st().y2Keys).toEqual([2]);
    st().undo();
    expect(st().y2Keys).toBeNull();
  });
  it("dropped on the bottom band, a column of the tile's own sheet becomes its X", async () => {
    const tile = mount();
    drag(tile, "drop", [COLUMN_DND], colour("c", [1]), { x: 200, y: 290 });
    await waitFor(() => expect(st().xKey).toBe(1));
    expect(st().focusedWindowId).toBe("w3");
  });
  it("the focused tile leaves it to its stage: no bands from the tile", () => {
    const tile = mount(true);
    drag(tile, "dragover", [COLUMN_DND], colour("c", [1]), { x: 390, y: 100 });
    expect(screen.queryByTestId("bands-w3")).toBeNull();
  });
});

