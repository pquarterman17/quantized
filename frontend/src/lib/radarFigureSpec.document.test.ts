import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";

const ds = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "d1", name: "r.dat",
  data: { time: [1, 2, 3, 4], values: [[1], [2], [3], [4]], labels: ["A"], units: [""], metadata: { x_category_labels: ["n", "e", "s", "w"] } },
  ...extra,
});
const doc = (chart?: { kind: "radar" }) =>
  createFigureDocument({ id: "f", name: "Radar", datasetId: "d1", view: { ...defaultPlotView(), polarMode: true, chart } });
const opts = { fmt: "svg", style: "default", dpi: 100, title: "" };

describe("a saved radar figure exported without being opened", () => {
  it("is a radar request (rows are spokes), never an XY plot", () => {
    const spec = buildFigureSpecFromDocument(doc({ kind: "radar" }), ds(), "x", opts);
    expect(spec.polar?.radar?.names).toEqual(["n", "e", "s", "w"]);
    expect(spec.polar?.radar?.spoke_deg).toHaveLength(4);
  });
  it("drops an excluded row's spoke and says so, as the screen does", () => {
    const spec = buildFigureSpecFromDocument(doc({ kind: "radar" }), ds({ excludedRows: [0] }), "x", opts);
    expect(spec.polar?.radar?.names).toEqual(["e", "s", "w"]);
    expect(spec.polar?.radar?.note).toMatch(/1 row left out/);
  });
});

describe("the legend switch on a radar and a Smith chart, saved figure and request", () => {
  const off = (chart: { kind: "radar" } | { kind: "smith" }) =>
    createFigureDocument({ id: "f", name: "C", datasetId: "d1", view: { ...defaultPlotView(), polarMode: true, chart, showLegend: false } });
  const two = (): Dataset => ({ id: "d1", name: "s.dat", data: { time: [0, 1, 2], values: [[0.2, 0.1], [0.3, 0.2], [0.1, 0.4]], labels: ["re", "im"], units: ["", ""], metadata: {} } });
  it("a radar chart with the switch off sends no curve text; on, it sends the names", () => {
    expect(buildFigureSpecFromDocument(off({ kind: "radar" }), ds(), "x", opts).polar?.radar?.curve_names).toEqual([""]);
    expect(buildFigureSpecFromDocument(doc({ kind: "radar" }), ds(), "x", opts).polar?.radar?.curve_names).toEqual(["A"]);
  });
  it("a Smith chart with the switch off sends an empty trace name; on, its name", () => {
    expect(buildFigureSpecFromDocument(off({ kind: "smith" }), two(), "x", opts).polar?.smith?.name).toBe("");
    const on = createFigureDocument({ id: "f", name: "C", datasetId: "d1", view: { ...defaultPlotView(), polarMode: true, chart: { kind: "smith" } } });
    expect(buildFigureSpecFromDocument(on, two(), "x", opts).polar?.smith?.name).not.toBe("");
  });
});
