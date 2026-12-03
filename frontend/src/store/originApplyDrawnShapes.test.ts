// Lines drawn on an Origin page reach the plot's shapes through the real apply (single window) and the
// spatial panel resolver (multi-panel stage); the user's own shapes survive and a re-apply replaces, never doubles.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveSpatialPanels } from "../lib/originSpatialPanels";
import type { Dataset, DataStruct, OriginFigure, Shape } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const book: DataStruct = {
  time: [1, 2, 3], values: [[1], [2], [3]], labels: ["B"], units: [""],
  metadata: { origin_book: "Book1", x_column_name: "", origin_column_names: ["B"], column_designations: { A: "X", B: "Y" } },
};
const LINE = { kind: "line" as const, name: "Line", x1: 2, y1: 0, x2: 2, y2: 3 };
const figure = (extra: Partial<OriginFigure>, name = "G"): OriginFigure =>
  ({ name, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 0, annotations: [], curves: [{ book: "Book1", x: "", y: "B" }], ...extra }) as OriginFigure;
const entry = (id: string, fig: OriginFigure) => ({ id, stem: "P", datasetId: "d1", siblingIds: ["d1"], figure: fig });
const own: Shape = { id: "mine", kind: "rect", x1: 0, y1: 0, x2: 1, y2: 1 };
const ds = (): Dataset => ({ id: "d1", name: "P:Book1", data: book });

beforeEach(() => {
  useApp.setState({
    datasets: [ds()], activeId: null, history: [], future: [], macroSteps: [], shapes: [own],
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [entry("lined", figure({ drawn_shapes: [LINE] })), entry("plain", figure({}, "H"))],
  });
});

describe("applyOriginFigure: drawn lines", () => {
  it("puts the line in the plot's shapes beside the user's own, and a re-apply does not double it", () => {
    useApp.getState().applyOriginFigure("lined");
    const mine = () => useApp.getState().shapes;
    expect(mine().map((s) => s.kind)).toEqual(["line"]);
    expect(mine()[0]).toMatchObject({ x1: 2, y1: 0, x2: 2, y2: 3, anchor: "data" });
    useApp.setState({ shapes: [...mine(), own] }); // the user draws a box on this plot
    useApp.getState().applyOriginFigure("lined");
    expect(mine().map((s) => s.kind).sort()).toEqual(["line", "rect"]);
    useApp.getState().applyOriginFigure("plain");
    expect(mine().filter((s) => s.id.startsWith("figmark-"))).toEqual([]);
  });
});

describe("resolveSpatialPanels: drawn lines", () => {
  it("each panel carries the lines of its own layer in its own data coordinates", () => {
    const a = { ...entry("a", figure({ drawn_shapes: [LINE] })), layer: 1 };
    const b = { ...entry("b", figure({ x_from: 0, x_to: 40 })), layer: 2 };
    const res = resolveSpatialPanels([a, b] as never, [ds()]);
    expect(res?.panels[0].shapes?.map((s) => ({ kind: s.kind, x1: s.x1, anchor: s.anchor }))).toEqual([{ kind: "line", x1: 2, anchor: "data" }]);
    expect(res?.panels[1].shapes).toBeUndefined();
  });
});
