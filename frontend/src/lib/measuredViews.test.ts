// Tools that read the rows of a worksheet themselves (Tabulate, the Smith and radar charts) read a SIMS element's measured cells
// only: the rows between its own depths are filled, not measured. N has 7 measured depths and 12 rows with a number (test/simsFixture.ts).

import { describe, expect, it } from "vitest";

import { tabulateView } from "../components/workshops/tabulate/tabulateRange";
import { sims } from "../test/simsFixture";
import { smithModel } from "./smithModel";

describe("Tabulate", () => {
  it("sees N's seven measured values, and an ordinary sheet's twelve", () => {
    const n = (ds = sims()) => tabulateView(ds, null, null).data!.values.map((row) => row[0]).filter(Number.isFinite);
    expect(n()).toHaveLength(7);
    expect(n(sims(false))).toHaveLength(12);
  });
  it("keeps the measured values exactly", () => {
    const rows = tabulateView(sims(), { from: 0, to: 6 }, null).data!;
    expect(rows.values.map((row) => row[0]).filter(Number.isFinite)).toEqual([2e17, 1e18, 6e18, 9e18]);
  });
});

describe("Smith chart", () => {
  it("draws a point only where both columns were measured", () => {
    const points = (ds = sims()) => smithModel(ds, [0, 1], {}, { kind: "smith", input: "s11" }).points.filter((p) => p.gamma !== null || p.outside).length;
    // N and O share no measured depth: no row holds a measured point of both
    expect(points()).toBe(0);
    expect(points(sims(false))).toBe(12); // N is blank outside its depths 0.5 to 9 (12 rows), O has a number everywhere
  });
});

describe("Overlay in one plot", () => {
  it("leaves the rows filled for an element undefined, so its line joins its measured points", async () => {
    const { buildOverlayPayload } = await import("./panelwindow");
    const { GRID, NY } = await import("../test/simsFixture");
    const col = buildOverlayPayload([sims()]).payload.data[1] as (number | null | undefined)[];
    expect(col).toHaveLength(GRID.length);
    expect(col.filter((v) => typeof v === "number")).toEqual(NY);
    expect(col.filter((v) => v === null)).toHaveLength(0);
    expect((buildOverlayPayload([sims(false)]).payload.data[1] as unknown[]).filter((v) => typeof v === "number")).toHaveLength(12);
  });
});

describe("Animation frames", () => {
  it("name the rows filled for an element in its curve's skip_rows, per frame, so every frame joins the measured points", async () => {
    const { frameWires, planByLevelFrames } = await import("./animationFrames");
    const { createFigureDocument } = await import("./figureDocument");
    const { defaultPlotView } = await import("./plotview");
    const { GRID } = await import("../test/simsFixture");
    const base = sims();
    const ds = { ...base, data: { ...base.data, labels: ["N", "O", "half"], units: ["", "", ""], values: base.data.values.map((row, i) => [...row, GRID[i] <= 4 ? 0 : 1]) } };
    const doc = createFigureDocument({ id: "f", name: "S", datasetId: "sims", view: { ...defaultPlotView(), xKey: null, yKeys: [0] }, groupKey: 2 });
    const wires = frameWires(planByLevelFrames(doc, ds), { format: "gif", frameMs: 200, loop: true, fixedAxes: true, filename: "a", dpi: 90 });
    // depths 0 .. 4: only 0.5, 1, 2.5 and 4 are measured for N (0 lies outside its range); depths 5.2 .. 10: 6, 8, 9
    expect(wires.map((w) => w.figure.series_styles?.[0]?.skip_rows)).toEqual([[0, 3, 5], [0, 2, 4, 6]]);
  });
});

describe("Page export", () => {
  it("names the rows filled for an element in its curve's skip_rows", async () => {
    const { buildSpatialPageRequest } = await import("./spatialPageExport");
    const { defaultPageSetup } = await import("./pageGeometry");
    const panel = { datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, pageRect: { left: 0.1, top: 0.1, width: 0.8, height: 0.3 } };
    const spec = buildSpatialPageRequest([panel as never], new Map([["d", sims().data]]), defaultPageSetup())!;
    const style = (spec.panels[0].figure.series_styles as { skip_rows?: number[] }[])[0];
    expect(style.skip_rows).toEqual([0, 3, 5, 7, 9, 11, 13]); // depths 0, 1.7, 3.1, 5.2, 7.4, 8.6 and 10
  });
});

describe("Axis scroll extents", () => {
  it("span the measured points of a curve only: a filled row next to an excluded extreme does not widen them", async () => {
    const { dataExtents } = await import("./axisScroll");
    // N's largest value (9e18, depth 4) is excluded; its filled neighbours (depths 3.1 and 5.2) lie on the line toward it
    const ds = sims(true, { excludedRows: [6] });
    const y = dataExtents(ds, null, [0], null, [], [], {}, "primary").y!;
    expect(y).toEqual([2e17, 6e18]); // the measured values left: .2 1 6 4 1 .5 (1e18)
    expect(dataExtents(sims(false, { excludedRows: [6] }), null, [0], null, [], [], {}, "primary").y![1]).toBeCloseTo(7.2e18, -15); // old reading: the filled 7.2e18 at depth 3.1
  });
});
