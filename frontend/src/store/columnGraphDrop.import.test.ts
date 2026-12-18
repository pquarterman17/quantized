// OS files dropped ON a graph window join that graph (store/columnGraphDrop.addImportedToGraph):
// the import must not re-point the window at the new data, and the import plus the add
// are ONE undo step. Real import slice and store; only the upload request is mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "../lib/api";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { DataStruct, Dataset } from "../lib/types";
import { addImportedToGraph } from "./columnGraphDrop";
import { importNow, stateNow } from "./importNow";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), uploadFile: vi.fn(), importFile: vi.fn() }));

const data = (label: string): DataStruct => ({ time: [0, 1, 2], values: [[1], [2], [3]], labels: [label], units: [""], metadata: {} });
const sheet = (id: string, name: string): Dataset => ({ id, name, data: data(name) });
const win = (id: string, datasetId: string): PlotWindow => ({
  id, kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const st = () => useApp.getState();
const live = () => st().datasets.find((d) => d.linkedCurves);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(uploadFile).mockResolvedValue(data("dropped"));
  useApp.setState({
    ...defaultPlotView(),
    datasets: [sheet("a", "decA.csv"), sheet("b", "other.csv")],
    workbooks: [], folders: [], selectedIds: ["a"],
    activeId: "a", plotWindows: [win("w1", "a"), win("w2", "b")], focusedWindowId: "w1", history: [], future: [],
  });
});

/** What PlotWindowFrame / the docked tile do on a file drop: capture the state, import, then add. */
const dropFiles = (targetId: string, windowId: string): Promise<boolean> => {
  const before = stateNow();
  return addImportedToGraph(targetId, windowId, importNow([new File(["x"], "decC.csv")]), before);
};

describe("an OS file dropped on a plain graph", () => {
  it("joins that graph: the window is not re-pointed at the file, no other window is touched", async () => {
    expect(await dropFiles("a", "w1")).toBe(true);
    const g = live()!;
    expect(g.linkedCurves?.map((c) => c.datasetId)).toContain("a");
    expect(g.linkedCurves).toHaveLength(2);
    expect(st().plotWindows.map((w) => w.id)).toEqual(["w1", "w2"]); // none opened or closed
    expect(st().plotWindows[0].datasetId).toBe(g.id); // the dropped-on window shows the graph the file joined
    expect(st().plotWindows[1].datasetId).toBe("b"); // another graph is not hijacked
    expect(st().datasets.map((d) => d.name)).toContain("decC.csv"); // the file is in the Library
  });
  it("is ONE undo step (import and add together), and redo brings it back", async () => {
    await dropFiles("a", "w1");
    expect(st().history.map((h) => h.label)).toEqual(["add dropped files to graph"]);
    st().undo();
    expect(st().datasets.map((d) => d.id)).toEqual(["a", "b"]);
    expect(st().activeId).toBe("a");
    expect(st().plotWindows.map((w) => w.datasetId)).toEqual(["a", "b"]);
    st().redo();
    expect(live()?.linkedCurves).toHaveLength(2);
  });
  it("a window that is not focused still keeps its own graph (the drop focuses it first)", async () => {
    st().focusWindow("w2");
    st().focusWindow("w1"); // what the frame does before dropOntoGraph
    useApp.setState({ plotWindows: st().plotWindows });
    expect(await dropFiles("a", "w1")).toBe(true);
    expect(st().plotWindows[1].datasetId).toBe("b");
  });
});

describe("an OS file dropped on a live graph", () => {
  it("appends a curve to it without re-pointing the window, one undo step", async () => {
    await dropFiles("a", "w1");
    const g = live()!;
    vi.mocked(uploadFile).mockResolvedValue(data("second"));
    const hist0 = st().history.length;
    expect(await dropFiles(g.id, "w1")).toBe(true);
    expect(live()?.linkedCurves).toHaveLength(3);
    expect(st().plotWindows[0].datasetId).toBe(g.id);
    expect(st().history.length).toBe(hist0 + 1);
    st().undo();
    expect(live()?.linkedCurves).toHaveLength(2);
    expect(st().plotWindows[0].datasetId).toBe(g.id);
  });
});
