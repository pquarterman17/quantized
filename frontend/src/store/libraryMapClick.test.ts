// Acceptance pass 16 U-b: a Library click or double-click on a map must make the map JOBS follow it
// (owner decision, pass 15 U3: the jobs follow the map window in use). Driven through the real store
// actions only: `activateFromLibrary` / `openFromLibrary` with the layout host's opener installed, and
// `mapJobDatasetId` read over the resulting store.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_MAP_VIEWS } from "../lib/mapView";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { dock, emptyLayout } from "../lib/windowLayout/ops";
import { mapJobDatasetId } from "../lib/windowLayout/mapCard";
import { installLibraryMapOpener } from "./libraryMapOpen";
import { useApp } from "./useApp";
import { openMapWindowFor } from "./windowLayoutMap";

function rsm(id: string, name: string): Dataset {
  const values: number[][] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) values.push([30 + i, 15 + j, 100 * (i + 1) + j]);
  return { id, name, data: { time: values.map((_, k) => k), values, labels: ["2Theta", "Omega", "Intensity"], units: ["deg", "deg", "counts"], metadata: { is2D: true, map_shape: [4, 4] } } };
}
const LINE: Dataset = { id: "d1", name: "line.csv", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["a"], units: [""], metadata: {} } };
const plot: PlotWindow = {
  id: "w1", kind: "plot", title: "Graph A", datasetId: "d1", geometry: { x: 40, y: 40, w: 480, h: 360 }, z: 1, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
};
const s = () => useApp.getState();
const jobs = () => mapJobDatasetId(s().layoutMode === "windows", s().plotWindows, s().datasets, s().activeId, s().windowLayout);
const flush = () => new Promise<void>((r) => setTimeout(r, 30));
const winOf = (datasetId: string) => s().plotWindows.find((w) => w.kind === "map" && w.datasetId === datasetId)!;

let uninstall: () => void;
beforeEach(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  useApp.setState({
    datasets: [rsm("k300", "300K.xrdml"), rsm("k400", "400K.xrdml"), LINE], activeId: "d1", plotWindows: [plot], focusedWindowId: "w1",
    layoutMode: "windows", windowLayout: dock(emptyLayout(), "plot:w1", "centre"), stageTab: "plot", mapViews: EMPTY_MAP_VIEWS,
    selectedIds: [], librarySelection: null,
  });
  uninstall = installLibraryMapOpener((id) => void openMapWindowFor(id));
  // Both maps open through the Library, 400K first, so 300K is in front.
  s().activateFromLibrary("k400");
  await flush();
  s().activateFromLibrary("k300");
  await flush();
});
afterEach(() => {
  uninstall();
  vi.unstubAllGlobals();
});

describe("a Library click on a map moves the map jobs to it", () => {
  it("front window 300K: a click on 400K brings its window forward and the jobs follow", async () => {
    expect(jobs()).toBe("k300");
    s().activateFromLibrary("k400");
    await flush();
    expect(jobs()).toBe("k400");
  });

  it("a double-click (openFromLibrary) does the same", async () => {
    s().openFromLibrary("k400");
    await flush();
    expect(jobs()).toBe("k400");
  });

  it("400K's window minimized: the click restores it, and the jobs follow", async () => {
    s().minimizeWindow(winOf("k400").id);
    expect(winOf("k400").winState).toBe("minimized");
    expect(jobs()).toBe("k300");
    s().activateFromLibrary("k400");
    await flush();
    expect(winOf("k400").winState).toBe("normal");
    expect(jobs()).toBe("k400");
  });

  it("400K's window closed: the click opens it again, and the jobs follow", async () => {
    s().closeWindow(winOf("k400").id);
    s().activateFromLibrary("k400");
    await flush();
    expect(jobs()).toBe("k400");
  });

  it.each(["analysis", "technique"] as const)("on the %s tab the click still moves the jobs", async (tab) => {
    useApp.setState({ stageTab: tab });
    s().activateFromLibrary("k400");
    await flush();
    expect(jobs()).toBe("k400");
  });

  it("on the analysis tab a map with no open window opens none (browsing stays passive)", async () => {
    s().closeWindow(winOf("k400").id);
    useApp.setState({ stageTab: "analysis" });
    s().activateFromLibrary("k400");
    await flush();
    expect(s().plotWindows.some((w) => w.kind === "map" && w.datasetId === "k400")).toBe(false);
    expect(s().activeId).toBe("k400");
  });

  it("on the analysis tab a minimized map window is restored by the click", async () => {
    s().minimizeWindow(winOf("k400").id);
    useApp.setState({ stageTab: "analysis" });
    s().activateFromLibrary("k400");
    await flush();
    expect(winOf("k400").winState).toBe("normal");
    expect(jobs()).toBe("k400");
  });
});
