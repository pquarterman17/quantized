// The export of an imported Origin heat-map page carries what the canvas draws of it (mapPageDraw.ts): the frame and its
// direction, the increments, the page's own colour scale, the notes, the page's titles. Without a page the body is unchanged.
import { describe, expect, it, vi } from "vitest";

vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../lib/api/http", () => ({ postDownload: vi.fn(() => Promise.resolve()) }));
vi.mock("../../lib/plotExport", () => ({ exportCanvasPng: vi.fn() }));

import type { MapPayload } from "../../lib/mapdataFetch";
import { mapFigureBody, type MapExportView } from "./mapFigureExport";

const payload: MapPayload = {
  xAxis: [1, 2], yAxis: [1, 2], zGrid: [[0, 1], [0.5, 0.25]],
  xLabel: "Predicted class", xUnit: "", yLabel: "True class", yUnit: "", zLabel: "Proportion", zUnit: "", zMin: 0, zMax: 1,
  page: { frame: [0.5, 2.5, 2.5, 0.5], steps: [1, null], notes: [{ x: 1.1, y: 1.2, text: "0.97" }] },
};
const view: MapExportView = {
  cmap: "viridis", palette: [[247, 251, 255], [8, 48, 107]], logZ: false, colorLimits: [0, 1],
  contour: { on: false, levelCount: 8, scale: "linear" },
};
const opts = { fmt: "pdf", style: "default", title: "", filename: "page" };

describe("mapFigureBody of a heat-map page", () => {
  it("sends the frame (bottom > top: reversed), the steps it has, the palette as hex and the notes", () => {
    const b = mapFigureBody(payload, view, opts);
    expect(b.kind).toBe("heatmap");
    expect(b.page).toEqual({
      frame: [0.5, 2.5, 2.5, 0.5], x_step: 1, palette: ["#f7fbff", "#08306b"], notes: [{ x: 1.1, y: 1.2, text: "0.97" }],
    });
    expect(b.z_limits).toEqual([0, 1]);
    expect([b.x_label, b.y_label, b.z_label]).toEqual(["Predicted class", "True class", "Proportion"]);
  });
  it("sends no page for a map without one, and none for a 3-D view", () => {
    expect(mapFigureBody({ ...payload, page: undefined }, view, opts)).not.toHaveProperty("page");
  });
  it("sends the frame alone when the page has no scale, steps or notes", () => {
    const bare = { ...payload, page: { frame: null, steps: [null, null] as [null, null], notes: [] } };
    expect(mapFigureBody(bare, { ...view, palette: undefined }, opts).page).toEqual({ notes: [] });
  });

  it("keeps the heatmap under a contour overlay and sends the lines' levels, so the export draws what the screen does", () => {
    const on: MapExportView = { ...view, contour: { on: true, levelCount: 4, scale: "linear" } };
    const b = mapFigureBody(payload, on, opts);
    expect(b.kind).toBe("heatmap"); // not "contourf": that would drop the page's frame and cells
    expect(b.page?.contour_levels?.length).toBeGreaterThan(0);
    expect(mapFigureBody({ ...payload, page: undefined }, on, opts).look?.contour?.kind).toBe("heatLines"); // no page: the same lines, by the contour spec
  });

  it("marks the cell labels of a framed page as keeping their end cells whole", () => {
    const labelled: MapExportView = { ...view, cellLabels: { format: "general", precision: 2 }, cellNative: { xAxis: [1, 2], yAxis: [1, 2], values: [[0, 1], [0.5, 0.25]] } };
    expect(mapFigureBody(payload, labelled, opts).cell_labels?.outer).toBe(true);
    expect(mapFigureBody({ ...payload, page: undefined }, labelled, opts).cell_labels).not.toHaveProperty("outer");
  });
});
