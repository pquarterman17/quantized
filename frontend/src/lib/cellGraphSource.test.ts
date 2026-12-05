// What a picture shows (lib/cellGraphSource.ts): a window's graph from its own columns (the focused one from the live columns), a saved figure from its
// bindings or its frozen snapshot, and nothing for a graph that is gone.

import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { graphChoices, graphPicture, type GraphSlice } from "./cellGraphSource";
import { defaultPlotView } from "./plotview";
import type { Dataset, DataStruct } from "./types";
import { useApp } from "../store/useApp";

const data = (k: number): DataStruct => ({ time: [0, 1, 2, 3], values: [0, 1, 2, 3].map((r) => [r * k, k === 1 ? r * r : (3 - r) * (3 - r) + k]), labels: ["A", "B"], units: ["", ""], metadata: {} });
const ds: Dataset = { id: "d", name: "d.csv", data: data(1) };
const main = useApp.getState().plotWindows[0];
const slice = (extra: Partial<GraphSlice> = {}): GraphSlice => ({ datasets: [ds], plotWindows: [{ ...main, datasetId: "d", title: "My graph", document: undefined }], editableFigures: [], focusedWindowId: null, activeId: "d", xKey: null, yKeys: null, ...extra });
const fig = (id: string, mode: "live" | "frozen") => createFigureDocument({ id, name: `Fig ${id}`, datasetId: "d", view: defaultPlotView(), ...(mode === "frozen" ? { data: { mode, snapshot: data(5) } } : {}) });

describe("graphPicture", () => {
  it("draws a window from its dataset, named by its title; another dataset gives another picture", () => {
    const a = graphPicture({ kind: "window", id: main.id }, slice());
    expect(a?.name).toBe("My graph");
    expect(a?.url).toMatch(/^data:image\/svg\+xml/);
    const b = graphPicture({ kind: "window", id: main.id }, slice({ datasets: [{ ...ds, data: data(3) }] }));
    expect(b?.url).not.toBe(a?.url);
  });
  it("the focused window is drawn from the live columns, the others from their own", () => {
    const own = graphPicture({ kind: "window", id: main.id }, slice({ focusedWindowId: null, yKeys: [1] }))?.url;
    const live = graphPicture({ kind: "window", id: main.id }, slice({ focusedWindowId: main.id, yKeys: [1] }))?.url;
    const liveOther = graphPicture({ kind: "window", id: main.id }, slice({ focusedWindowId: main.id, yKeys: [0] }))?.url;
    expect(live).not.toBe(liveOther);
    expect(own).toBe(graphPicture({ kind: "window", id: main.id }, slice({ focusedWindowId: null, yKeys: [0] }))?.url);
  });
  it("a saved figure draws from its data (live: the dataset; frozen: its snapshot), and a gone graph is null", () => {
    const live = graphPicture({ kind: "figure", id: "f1" }, slice({ editableFigures: [fig("f1", "live")] }));
    const frozen = graphPicture({ kind: "figure", id: "f2" }, slice({ editableFigures: [fig("f2", "frozen")] }));
    expect(live?.name).toBe("Fig f1");
    expect(frozen?.url).not.toBe(live?.url);
    expect(graphPicture({ kind: "figure", id: "gone" }, slice())).toBeNull();
    expect(graphPicture({ kind: "window", id: "gone" }, slice())).toBeNull();
  });
  it("takes the sheet's own colours when given them (dark), and keeps the tile's light drawing otherwise", () => {
    const svg = (ink?: { bg: string; axis: string; text: string }) => decodeURIComponent(graphPicture({ kind: "window", id: main.id }, slice(), ink)!.url!);
    expect(svg()).toContain("#ffffff");
    const dark = svg({ bg: "#101114", axis: "#808890", text: "#909aa6" });
    expect(dark).toContain("#101114");
    expect(dark).not.toContain("#ffffff");
    expect(dark).not.toContain("#a9b3c1");
    const empty = decodeURIComponent(graphPicture({ kind: "window", id: main.id }, slice({ datasets: [] }), { bg: "#101114", axis: "#808890", text: "#909aa6" })!.url!);
    expect(empty).not.toContain("#f4f6f9");
  });
  it("lists the open graph windows and the saved figures", () => {
    const s = slice({ editableFigures: [fig("f1", "live")], plotWindows: [{ ...main, title: "My graph" }, { ...main, id: "snap", kind: "snapshot" }] });
    expect(graphChoices(s)).toEqual([{ kind: "window", id: main.id, name: "My graph" }, { kind: "figure", id: "f1", name: "Fig f1" }]);
  });
});
