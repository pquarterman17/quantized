// A matrix several Origin pages draw gets one map window per page (openMapWindowFor's `figureId`): each page opens its
// own window, reopening a page brings ITS window forward, a window that names no page yet adopts the first page that
// asks, and a request with no page (a Library click) finds any window of the matrix.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_MAP_VIEWS } from "../lib/mapView";
import type { Dataset } from "../lib/types";
import { dock, emptyLayout } from "../lib/windowLayout/ops";
import { useApp } from "./useApp";
import { openMapWindowFor } from "./windowLayoutMap";

const grid: Dataset = {
  id: "m1", name: "VM1",
  data: {
    time: [0, 1, 2, 3], values: [[1, 1, 0], [2, 1, 1], [1, 2, 2], [2, 2, 3]], labels: ["X", "Y", "Z"], units: ["", "", ""],
    metadata: { is2D: true, map_shape: [2, 2] },
  },
};
const s = () => useApp.getState();
const maps = () => s().plotWindows.filter((w) => w.kind === "map");

beforeEach(() => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  useApp.setState({
    datasets: [grid], activeId: "m1", plotWindows: [], focusedWindowId: null, layoutMode: "windows",
    windowLayout: dock(emptyLayout(), "plot:none", "centre"), mapViews: EMPTY_MAP_VIEWS,
  } as never);
});

describe("map windows of a matrix that several pages draw", () => {
  it("gives each page its own window and brings the right one forward again", async () => {
    const a = await openMapWindowFor("m1", "figA");
    const b = await openMapWindowFor("m1", "figB");
    expect(a && "id" in a && b && "id" in b && a.id !== b.id).toBe(true);
    expect(maps().map((w) => w.mapFigureId)).toEqual(["figA", "figB"]);
    const again = await openMapWindowFor("m1", "figA");
    expect(again && "id" in again && again.id).toBe(a && "id" in a && a.id);
    expect(again && "existed" in again && again.existed).toBe(true);
    expect(maps()).toHaveLength(2);
  });

  it("lets a window that names no page adopt the first page that asks", async () => {
    const plain = await openMapWindowFor("m1");
    expect(maps()[0].mapFigureId).toBeUndefined();
    const a = await openMapWindowFor("m1", "figA");
    expect(a && "id" in a && plain && "id" in plain && a.id).toBe(plain && "id" in plain && plain.id);
    expect(maps().map((w) => w.mapFigureId)).toEqual(["figA"]);
  });

  it("finds a window of the matrix for a request with no page, and keeps its page", async () => {
    await openMapWindowFor("m1", "figA");
    await openMapWindowFor("m1");
    expect(maps().map((w) => w.mapFigureId)).toEqual(["figA"]);
  });

  it("is one undo step per new window", async () => {
    await openMapWindowFor("m1", "figA");
    await openMapWindowFor("m1", "figB");
    s().undo();
    expect(maps().map((w) => w.mapFigureId)).toEqual(["figA"]);
  });
});
