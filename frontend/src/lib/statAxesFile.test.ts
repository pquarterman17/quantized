// Files saved before the statistics plot read the window's range, step and typed titles (lib/statAxesFile): an old file's
// statistics window carried the X-Y plot's zoom and titles in those fields, and must open drawing what it always drew,
// with the zoom and titles one switch away; a file saved now keeps a typed statistics range, also when nothing is parked;
// a template (no parked field) keeps its range and titles.
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { figureDocumentToPlotView } from "./figureDocument";
import { defaultPlotView } from "./plotview";
import { sanitizePlotView } from "./plotviewRead";
import { statAxisView } from "./statAxisView";
import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import { useApp } from "../store/useApp";
import { plotWindowView } from "../store/windowDocuments";

const DS: Dataset = { id: "sf", name: "s.csv", data: { time: [0, 1, 2], values: [[1, 2], [3, 4], [5, 6]], labels: ["a", "b"], units: ["", ""], metadata: {} } };
const st = () => useApp.getState();
const ZOOM = { xLim: [10, 20] as [number, number], yLim: [0, 5] as [number, number], xAxisLabel: "Field (Oe)", yAxisLabel: "Moment" };
const KEYS = ["xLim", "yLim", "xStep", "yStep", "xAxisLabel", "yAxisLabel"] as const;

beforeEach(() => {
  const init = useApp.getInitialState();
  useApp.setState({ ...init, datasets: [DS], activeId: "sf", yKeys: [0], statMode: false, history: [], future: [] } as never);
});

/** The file text of the focused window as it is saved now. */
const save = () => serializeWorkspace({ ...st(), plotWindows: st().windowsForSave() });
/** The same file as an older release wrote it: no `axesParked` in any window's view or document. */
function asOlderRelease(text: string): string {
  const strip = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(strip);
    if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => k !== "axesParked").map(([k, v]) => [k, strip(v)]));
    return o;
  };
  return JSON.stringify(strip(JSON.parse(text)));
}
const reopen = (text: string) => {
  useApp.setState(useApp.getInitialState(), true);
  st().loadWorkspace(parseWorkspace(text));
};
const fields = () => Object.fromEntries(KEYS.map((k) => [k, st()[k]]));
const BLANK = { xLim: null, yLim: null, xStep: null, yStep: null, xAxisLabel: "", yAxisLabel: "" };

describe("a file saved before this change", () => {
  it("opens a statistics window drawing as it always did, and the switch back gives the zoom and titles back", async () => {
    useApp.setState({ ...ZOOM, statMode: true, statPicks: { mode: "histogram" } } as never);
    const old = asOlderRelease(save());
    expect(old).not.toContain("axesParked");
    reopen(old);
    expect(st().statMode).toBe(true);
    expect(fields()).toEqual(BLANK); // the statistics plot sees no zoom and no titles
    expect(statAxisView(st(), "histogram")).toBeNull(); // so it draws exactly as before: nothing is stamped on the draw
    expect(st().axesParked).toMatchObject(ZOOM); // parked, not lost
    await act(async () => { st().setStatMode(false); await import("./statAxisFields"); });
    expect(st()).toMatchObject(ZOOM);
  });
  it("a window in X-Y mode is not touched", () => {
    useApp.setState({ ...ZOOM, statMode: false } as never);
    reopen(asOlderRelease(save()));
    expect(st()).toMatchObject(ZOOM);
    expect(st().axesParked).toBeUndefined();
  });
  it("an imported statistics page with nothing typed parks only blanks and keeps its own range in the picks", () => {
    const valueRange: [number, number] = [-0.5, 3.5];
    useApp.setState({ statMode: true, statPicks: { mode: "box", valueRange } } as never);
    reopen(asOlderRelease(save()));
    expect(fields()).toEqual(BLANK);
    expect(st().axesParked).toEqual(BLANK); // nothing typed: what is parked is blank
    expect(st().statPicks.valueRange).toEqual(valueRange);
  });
});

describe("a file saved by this version", () => {
  it("keeps a typed statistics range through save and reopen, also when nothing was parked", () => {
    useApp.setState({ statMode: true, yLim: [0, 9], yAxisLabel: "Counts" } as never);
    expect(st().axesParked).toBeUndefined();
    const text = save();
    expect(JSON.parse(text).plotWindows[0].view.axesParked).toEqual({}); // the writer marks a statistics window
    reopen(text);
    expect(st()).toMatchObject({ statMode: true, yLim: [0, 9], yAxisLabel: "Counts" });
  });
  it("keeps what is parked beside it", () => {
    useApp.setState({ statMode: true, yLim: [0, 9], axesParked: { xLim: [1, 2], yAxisLabel: "Voltage" } } as never);
    reopen(save());
    expect(st()).toMatchObject({ yLim: [0, 9] });
    expect(st().axesParked).toMatchObject({ xLim: [1, 2], yAxisLabel: "Voltage" });
  });
  it("marks only windows in statistics mode", () => {
    useApp.setState({ statMode: false, yLim: [0, 9] } as never);
    const win = JSON.parse(save()).plotWindows[0];
    expect(win.view.axesParked).toBeUndefined();
  });
});

describe("a template keeps its range and titles", () => {
  it("a view read as a template's (no parked field) is not parked", () => {
    const view = sanitizePlotView({ ...defaultPlotView(), statMode: true, yLim: [0, 9], xAxisLabel: "Field (Oe)" });
    expect(view).toMatchObject({ statMode: true, yLim: [0, 9], xAxisLabel: "Field (Oe)" });
    expect(view.axesParked).toBeUndefined();
  });
  it("the saved window's own view round-trips unchanged through the window helper", () => {
    useApp.setState({ statMode: true, yLim: [0, 9] } as never);
    const w = st().windowsForSave().find((x) => x.kind === "plot")!;
    expect(plotWindowView(w).yLim).toEqual([0, 9]);
  });
});

describe("a figure saved in the Library follows the same two rules", () => {
  const saved = (): { id: string } => {
    st().focusWindow(st().createWindow("sf"));
    useApp.setState({ ...ZOOM, statMode: true, statPicks: { mode: "histogram" } } as never);
    const id = st().saveFigure(st().focusedWindowId!)!;
    return { id };
  };
  const reread = (text: string, id: string) => figureDocumentToPlotView(parseWorkspace(text).editableFigures.find((f) => f.id === id)!);
  it("an older file's: the X-Y plot's zoom and titles are parked, so it draws as it always did", () => {
    const { id } = saved();
    expect(reread(asOlderRelease(save()), id)).toMatchObject({ ...BLANK, axesParked: ZOOM });
  });
  it("one saved now keeps the range and titles typed for the statistics plot", () => {
    const { id } = saved();
    expect(reread(save(), id)).toMatchObject({ ...ZOOM, axesParked: {} });
  });
});
