// Audit 2026-12-26, area 4, D2: a file dropped ON a graph must not roll the windows back to the moment of the drop.
// The upload is held with a deferred (docs/testing.md), the user's edits are made into that window, then it is
// released. Real import slice and store; only the upload request is mocked.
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
const titleOf = (id: string) => st().plotWindows.find((w) => w.id === id)?.title;

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

/** Hold every upload: `next()` resolves once the import is parked in one, with the function that releases it. */
function heldUploads() {
  const parked: { entered: ReturnType<typeof deferred<void>>; gate: ReturnType<typeof deferred<DataStruct>> }[] = [];
  const slot = (i: number) => (parked[i] ??= { entered: deferred<void>(), gate: deferred<DataStruct>() });
  let calls = 0;
  vi.mocked(uploadFile).mockImplementation(() => {
    const s = slot(calls++);
    s.entered.resolve();
    return s.gate.promise;
  });
  return { parkedIn: (i: number) => slot(i).entered.promise, release: (i: number, label: string) => slot(i).gate.resolve(data(label)) };
}

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    ...defaultPlotView(),
    datasets: [sheet("a", "decA.csv"), sheet("b", "other.csv")],
    workbooks: [], folders: [], selectedIds: ["a"],
    activeId: "a", plotWindows: [win("w1", "a"), win("w2", "b")], focusedWindowId: "w1", history: [], future: [],
  });
});

/** What PlotWindowFrame does on a file drop: capture the state, import, then add. */
const dropFiles = (names: string[]): Promise<boolean> => {
  const before = stateNow();
  return addImportedToGraph("a", "w1", importNow(names.map((n) => new File(["x"], n))), before);
};

describe("a file dropped on a graph while the user keeps working (audit D2)", () => {
  it("keeps a title typed and a window opened while the file was read, and they keep their own undo steps", async () => {
    const up = heldUploads();
    const dropped = dropFiles(["decC.csv"]);
    await up.parkedIn(0);
    st().renameWindow("w2", "typed while it loaded"); // an undo-able edit of the user's
    const opened = st().duplicateWindow("w2")!; // and a window opened meanwhile
    st().focusWindow("w1");
    expect(opened).toBeTruthy();
    up.release(0, "dropped");
    expect(await dropped).toBe(true);

    // The edit and the window are still there...
    expect(titleOf("w2")).toBe("typed while it loaded");
    expect(st().plotWindows.some((w) => w.id === opened)).toBe(true);
    // ...and the drop did what a drop does: the file joined the graph of the window dropped on.
    const g = live()!;
    expect(g.linkedCurves).toHaveLength(2);
    expect(st().plotWindows.find((w) => w.id === "w1")?.datasetId).toBe(g.id);
    expect(st().plotWindows.find((w) => w.id === "w2")?.datasetId).toBe("b");
    expect(st().plotWindows.filter((w) => w.datasetId && st().datasets.find((d) => d.id === w.datasetId)?.name === "decC.csv")).toEqual([]);

    // One Undo takes back the drop and ONLY the drop.
    const labels = st().history.map((h) => h.label);
    expect(labels.at(-1)).toBe("add dropped files to graph");
    expect(labels.slice(0, -1)).toContain("rename window");
    st().undo();
    expect(st().datasets.map((d) => d.id)).toEqual(["a", "b"]);
    expect(titleOf("w2")).toBe("typed while it loaded");
    expect(st().plotWindows.some((w) => w.id === opened)).toBe(true);
    expect(st().plotWindows.find((w) => w.id === "w1")?.datasetId).toBe("a");
    // The user's own steps are still theirs to undo, one at a time, down to the rename.
    while (st().history.length > 0 && st().history.at(-1)!.label !== "rename window") st().undo();
    expect(titleOf("w2")).toBe("typed while it loaded");
    st().undo();
    expect(titleOf("w2")).toBe("");
    expect(st().history).toEqual([]);
  });

  it("two files, an edit between them: the edit keeps its own step and is never folded into the drop's", async () => {
    const up = heldUploads();
    const dropped = dropFiles(["decC.csv", "decD.csv"]);
    await up.parkedIn(0);
    up.release(0, "first");
    await up.parkedIn(1); // the first file has landed, the second is still being read
    st().renameWindow("w2", "between the files");
    up.release(1, "second");
    expect(await dropped).toBe(true);
    expect(titleOf("w2")).toBe("between the files");
    expect(live()?.linkedCurves).toHaveLength(3);
    expect(st().history.map((h) => h.label)).toEqual(["add dataset", "rename window", "add dropped files to graph"]);
    st().undo(); // the second file and the add
    expect(titleOf("w2")).toBe("between the files");
    expect(st().datasets.map((d) => d.name)).toEqual(["decA.csv", "other.csv", "decC.csv"]);
    st().undo(); // the user's rename, and only it
    expect(titleOf("w2")).toBe("");
    expect(st().datasets.map((d) => d.name)).toEqual(["decA.csv", "other.csv", "decC.csv"]);
  });

  it("nothing done meanwhile: the windows, the focus and the one undo step are exactly as before the fix", async () => {
    const up = heldUploads();
    const before = stateNow();
    const dropped = addImportedToGraph("a", "w1", importNow([new File(["x"], "decC.csv")]), before);
    await up.parkedIn(0);
    up.release(0, "dropped");
    expect(await dropped).toBe(true);
    const g = live()!;
    expect(st().plotWindows.map((w) => w.id)).toEqual(["w1", "w2"]);
    expect(st().plotWindows[1]).toBe(before.plotWindows[1]); // the very record: untouched
    expect(st().plotWindows[0].datasetId).toBe(g.id);
    expect(st().focusedWindowId).toBe("w1");
    expect(st().history.map((h) => h.label)).toEqual(["add dropped files to graph"]);
    st().undo();
    expect(st().datasets.map((d) => d.id)).toEqual(["a", "b"]);
    expect(st().activeId).toBe("a");
    expect(st().plotWindows.map((w) => w.datasetId)).toEqual(["a", "b"]);
    expect(st().history).toEqual([]);
  });
});
