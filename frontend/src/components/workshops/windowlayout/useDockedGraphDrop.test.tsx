// A docked plot tile takes graph data dropped on it whether or not it has the focus
// (a floating window's frame always did): the "+ Add as curves" tint, then the drop adds.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { COLUMN_DND, DATASET_DND } from "../../Library/dnd";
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
      {drop.adding && <div>+ Add as curves</div>}
    </div>
  );
}

function drag(el: Element, kind: "dragover" | "drop", types: string[], data: Record<string, string>) {
  const e = new Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", { value: { types, getData: (t: string) => data[t] ?? "", setData: () => {}, files: [] } });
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
