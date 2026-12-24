import { describe, expect, it } from "vitest";

import { useApp } from "../store/useApp";
import { seedProjectLayout } from "../store/windowLayoutRun";
import { entityActions } from "./paletteEntities";
import type { Dataset } from "./types";

const ds = (id: string, labels: string[], metadata: object) =>
  ({ id, name: id, data: { time: [0, 1], values: [labels.map(() => 1), labels.map(() => 2)], labels, units: labels.map(() => ""), metadata } }) as unknown as Dataset;
const open = (id: string) => entityActions().find((a) => a.id === `entity.dataset.${id}`)!.run();

describe('palette "@" datasets', () => {
  it("opens a 2-D map in the Map view and a 1-D scan in the Plot view", () => {
    useApp.setState({ datasets: [ds("scan", ["m"], {}), ds("map", ["x", "y", "z"], { is2D: true })], activeId: "scan", stageTab: "plot" });
    open("map");
    expect(useApp.getState()).toMatchObject({ activeId: "map", stageTab: "map" });
    useApp.setState({ stageTab: "worksheet" });
    open("scan");
    expect(useApp.getState()).toMatchObject({ activeId: "scan", stageTab: "plot" });
  });
});

describe('palette "@" graphs', () => {
  const app = () => useApp.getState();
  const run = (id: string) => entityActions().find((a) => a.id === `entity.window.${id}`)!.run();
  const winOf = (id: string) => app().plotWindows.find((w) => w.id === id)!;
  const twoGraphs = () => {
    useApp.setState({ datasets: [ds("a", ["m"], {}), ds("b", ["m"], {})], activeId: "a", plotWindows: [], focusedWindowId: null, layoutMode: "classic", windowLayout: null });
    const a = app().createWindow("a");
    const b = app().createWindow("b");
    app().focusWindow(b);
    return [a, b];
  };

  it("brings a minimized graph back on screen and focuses it", () => {
    const [a] = twoGraphs();
    app().minimizeWindow(a);
    run(a);
    expect(winOf(a).winState).toBe("normal");
    expect(app()).toMatchObject({ focusedWindowId: a, activeId: "a", stageTab: "plot" });
  });

  it("reopens a closed placement in the windows layout", () => {
    const [a] = twoGraphs();
    useApp.setState({ layoutMode: "windows" });
    const layout = seedProjectLayout(app());
    const ref = `plot:${a}` as const;
    useApp.setState({ windowLayout: { ...layout, placements: { ...layout.placements, [ref]: { ...layout.placements[ref]!, open: false } } } });
    app().minimizeWindow(a);
    run(a);
    expect(app().windowLayout?.placements[ref]?.open).toBe(true);
    expect(winOf(a).winState).toBe("normal");
    expect(app().focusedWindowId).toBe(a);
    useApp.setState({ layoutMode: "classic", windowLayout: null });
  });

  it("says what kind a non-plot window is", () => {
    const [a] = twoGraphs();
    const sheet = app().createDocumentWindow("worksheet", "a");
    const map = app().createDocumentWindow("map", "a");
    const of = (id: string) => entityActions().find((x) => x.id === `entity.window.${id}`)!.description;
    expect([of(a), of(sheet), of(map)]).toEqual(["Open window", "Worksheet window", "Map window"]);
  });
});
