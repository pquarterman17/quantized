// A stacked view's vector export is one panel per stack slot (plot audit round
// 4), cut from the flat spec and styled as the one-series canvas panel draws.
import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { seriesColor } from "./seriesStyleCycle";
import { stackPageRequest, type StackExportView } from "./stackPageExport";

const flat = (over: Partial<FigureSpec> = {}): FigureSpec => ({
  dataset: { time: [0, 1, 2], values: [[1, 2, 3], [4, 5, 6], [7, 8, 9]], labels: ["A", "B", "C"], units: ["u", "v", "w"], metadata: {} },
  y_keys: [0, 2, 1],
  y_scale: "log",
  x_scale: "linear",
  y2_keys: [1],
  fmt: "svg",
  style: "aps",
  dpi: 300,
  title: "Depth profile",
  series_styles: [{ color: "#111111" }, { color: "#222222", line: "dashed" }, { color: "#333333" }],
  error_spans: [null, { y: { plus: [1, 1, 1], minus: [1, 1, 1] } }, null],
  waterfall_offsets: [0, 1, 2],
  overrides: {
    legend: { show: true, loc: "auto" },
    x_lim: [0, 2],
    y_lim: [1, 9],
    grid: true,
    spines: { top: true, right: true },
    annotations: [{ x: 1, y: 1, text: "note" }],
  },
  filename: "scan",
  ...over,
});

const view = (over: Partial<StackExportView> = {}): StackExportView => ({
  channels: [0, 2, 1],
  seriesStyles: { 2: { color: "#abcdef" } },
  seriesLabels: { 1: "Renamed" },
  ...over,
});

describe("stackPageRequest", () => {
  it("every panel keeps the titles' look the stack canvas draws, and none of the dragged offsets", () => {
    const look = { x: { color: "#cc0000", family: "DejaVu Serif" }, y: { italic: true, color: "#0044cc" } };
    const page = stackPageRequest(flat({ axis_label_styles: look, axis_label_offsets: { x: [3, 4] } }), view())!;
    expect(page.panels.map((p) => p.figure.axis_label_styles)).toEqual([look, look, look]);
    expect(page.panels.every((p) => p.figure.axis_label_offsets === undefined)).toBe(true);
  });

  it("lays one panel per channel down one column, sharing x, as the page route's stack", () => {
    const page = stackPageRequest(flat(), view())!;
    expect(page).toMatchObject({ rows: 3, cols: 1, stack: true, link_x: true, label_format: "none", fmt: "svg", style: "aps", dpi: 300, filename: "scan" });
    expect(page.panels.map((p) => [p.row, p.col, p.label, p.figure.y_keys])).toEqual([
      [0, 0, "", [0]],
      [1, 0, "", [2]],
      [2, 0, "", [1]],
    ]);
    expect(page.panels.map((p) => p.figure.title)).toEqual(["Depth profile", "", ""]);
    expect(page.panels.every((p) => p.figure.y_scale === "log")).toBe(true);
  });

  it("styles each panel as a one-series canvas: its own colour if chosen, else the first palette colour", () => {
    const [a, c, b] = stackPageRequest(flat(), view())!.panels.map((p) => p.figure.series_styles?.[0]);
    expect(a?.color).toBe(seriesColor(0));
    expect(c?.color).toBe("#abcdef");
    expect(b).toMatchObject({ color: seriesColor(0), legend: "Renamed" });
    expect(b?.line).toBeUndefined();
  });

  it("keeps what the canvas stack draws and drops what it does not", () => {
    const panels = stackPageRequest(flat(), view())!.panels.map((p) => p.figure);
    expect(panels[1].error_spans).toEqual([{ y: { plus: [1, 1, 1], minus: [1, 1, 1] } }]);
    expect(panels[0].error_spans).toBeUndefined();
    for (const f of panels) {
      expect(f.overrides).toEqual({ legend: { show: false }, x_lim: [0, 2], grid: true, spines: { top: true, right: true } });
      expect(f.y2_keys).toBeUndefined();
      expect(f.waterfall_offsets).toBeUndefined();
    }
  });

  it("declines a view it cannot draw panel for panel", () => {
    expect(stackPageRequest(flat(), view({ channels: [0] }))).toBeNull();
    expect(stackPageRequest(flat({ y_keys: [0, 2] }), view())).toBeNull();
    expect(stackPageRequest(flat({ facets: [] }), view())).toBeNull();
    expect(stackPageRequest(flat({ overrides: { x_breaks: [[0, 1]] } }), view())).toBeNull();
  });
});

describe("graph layers on a stack", () => {
  const tableLayer = { id: "t", kind: "table" as const, at: [0.6, 0.1, 0.3, 0.2] as [number, number, number, number], rows: [["p", "v"], ["m", "1"]], header: true, auto: true as const };
  const imageLayer = { id: "i", kind: "image" as const, at: [0.1, 0.4, 0.2, 0.2] as [number, number, number, number], src: "data:image/png;base64,iVBORw0KGgo=", name: "x" };
  const wired = (over: Partial<FigureSpec> = {}) =>
    flat({ overrides: { ...flat().overrides, layers: [
      { kind: "table", at: [...tableLayer.at], rows: tableLayer.rows, header: true, auto: true },
      { kind: "image", at: [...imageLayer.at], src: imageLayer.src },
    ] }, ...over });

  it("rides the panel of the channel its fit curve was made for, and the image the panel that holds it", async () => {
    const { rememberTableOwner, resetTableOwners } = await import("./tableOwners");
    rememberTableOwner("t", { datasetId: "d1", yKey: 1 });
    const page = stackPageRequest(wired(), view({ datasetId: "d1", layers: [tableLayer, imageLayer] }))!;
    expect(page.panels.map((p) => (p.figure.overrides?.layers ?? []).map((l) => l.kind))).toEqual([[], ["image"], ["table"]]);
    expect(page.panels[2]!.figure.overrides!.layers![0]).toMatchObject({ kind: "table", auto: true, at: [0.6, 0.1, 0.3, 0.2] });
    resetTableOwners();
  });

  it("a plot with no layers posts the panels it always did", () => {
    const page = stackPageRequest(flat(), view({ datasetId: "d1", layers: [] }))!;
    expect(page.panels.every((p) => p.figure.overrides?.layers === undefined)).toBe(true);
  });

  it("names the layers it leaves out and the notes it does not draw", async () => {
    const { stackLeftOutNote } = await import("./stackPageExport");
    const note = stackLeftOutNote(wired(), view({ datasetId: "d1", layers: [tableLayer, imageLayer] }))!;
    expect(note).toMatch(/^Not drawn in this view: results table \(it is not linked to a fit in this session, so its panel is unknown\); 1 note /);
  });
});
