// "Export page" of a panel window (docs/panels_own_contract.md, step 6): the request is built from the SAME resolved cell the screen draws
// (`cellPlotView`), in the grid the screen lays out, with no legend and the sheet's name as each panel's title.
import { describe, expect, it } from "vitest";

import { cellPlotView, resolvedCells } from "../../lib/panelCells";
import { buildPanelWindowPage, panelWindowExportRefusal, withDrawnRange } from "./panelWindowExport";
import { panelGridShape } from "../../lib/panelwindow";
import type { Dataset } from "../../lib/types";

const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3, 4], values: [[1, 4], [2, 3], [3, 2], [4, 1]], labels: ["u", "w"], units: ["V", "V"], metadata: {} },
});
const sheets = [sheet("a"), sheet("b"), sheet("c")];
const win = {
  id: "w9",
  panel: {
    datasetIds: ["a", "b", "c"], layout: "grid" as const,
    cellViews: { "cell:b#0": { xLim: [2, 3] as [number, number], yLog: true, yAxisLabel: "Own", showGrid: false, seriesStyles: { 0: { color: "#ff0000" } }, seriesLabels: { 0: "Hot" } } },
  },
};

const page = () => {
  const { shown } = resolvedCells(win, sheets);
  const views = shown.map((p, k) => ({ sheet: sheets[k], view: cellPlotView(p), row: p.row, col: p.col }));
  return buildPanelWindowPage(win, views, panelGridShape("grid", 3), {});
};

describe("the page of a panel window", () => {
  it("lays the cells out as the screen does and names each by its sheet, with no letters", () => {
    const p = page();
    expect([p.rows, p.cols]).toEqual([2, 2]);
    expect(p.panels.map((x) => [x.row, x.col, x.title])).toEqual([[0, 0, "a.csv"], [0, 1, "b.csv"], [1, 0, "c.csv"]]);
    expect(p.label_format).toBe("none");
  });

  it("titles a cell split to one Y channel as the screen header does: the sheet's name, then the channel", () => {
    const two = { ...sheets[0]!, data: { ...sheets[0]!.data, values: sheets[0]!.data.values.map((r) => [r[0]!, r[0]!]), labels: ["V", "I"], units: ["", ""] } };
    const views = [0, 1].map((c) => ({ sheet: two, view: cellPlotView(resolvedCells(win, sheets).shown[0]!), row: 0, col: c, channel: c }));
    expect(buildPanelWindowPage(win, views, { rows: 1, cols: 2 }, {}).panels.map((x) => x.title)).toEqual(["a.csv · V", "a.csv · I"]);
    expect(buildPanelWindowPage(win, [{ ...views[0]!, channel: null }], { rows: 1, cols: 1 }, {}).panels[0]!.title).toBe("a.csv");
  });

  it("carries a cell's own range, scale, title, grid and curve look, and leaves the others as the default view", () => {
    const [a, b] = page().panels.map((x) => x.figure);
    expect(b.overrides).toMatchObject({ x_lim: [2, 3], grid: false });
    expect(b.y_scale).toBe("log");
    expect(b.y_label).toBe("Own");
    expect(JSON.stringify(b)).toContain("#ff0000");
    expect(a.overrides?.x_lim).toBeUndefined();
    expect(a.y_scale).not.toBe("log");
  });

  it("draws no legend: the screen's cell has none", () => {
    for (const x of page().panels) expect(x.figure.overrides?.legend?.show).toBe(false);
  });

  it("draws a legend on the cells the window's setting names, upper right, and none elsewhere", () => {
    const { shown } = resolvedCells(win, sheets);
    const views = shown.map((p, k) => ({ sheet: sheets[k], view: cellPlotView(p), row: p.row, col: p.col, legend: k === 0 }));
    const shows = buildPanelWindowPage(win, views, panelGridShape("grid", 3), {}).panels.map((x) => x.figure.overrides?.legend);
    expect(shows[0]).toMatchObject({ show: true, loc: "upper right" });
    expect(shows[1]?.show).toBe(false);
    expect(shows[2]?.show).toBe(false);
    const faces = buildPanelWindowPage(win, views, panelGridShape("grid", 3), {}).panels.map((x) => x.figure.text_fonts?.legend);
    expect(faces[0]).toMatchObject({ bg: "axes", bg_alpha: 0.2 }); // a see-through face: the curves under it stay visible
    expect(faces[0]?.bg_auto).toBe(true); // the app's default face: the export may make it readable over a curve
    expect(faces[1]?.bg).toBeUndefined(); // NEG: a cell without a legend sends no face
  });

  it("an axis with no range of its own takes the range the screen draws; a typed range wins", () => {
    const own = cellPlotView(resolvedCells(win, sheets).shown[1]); // cell b: xLim typed
    const v = withDrawnRange(own, { x: [1, 9], y: [2, 10] });
    expect(v.xLim).toEqual([2, 3]);
    expect(v.yLim).toEqual([2, 10]);
    expect(withDrawnRange(own, { x: null, y: null }).yLim).toBeNull();
  });

  it("refuses an overlay window and an empty one, with the reason", () => {
    expect(panelWindowExportRefusal("overlay", 3)).toMatch(/overlay/);
    expect(panelWindowExportRefusal("grid", 0)).toMatch(/no datasets/);
    expect(panelWindowExportRefusal("grid", 2)).toBeNull();
  });
});
