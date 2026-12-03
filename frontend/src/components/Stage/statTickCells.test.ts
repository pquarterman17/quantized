import { describe, expect, it } from "vitest";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { axisStyleWire, cellTiers } from "../../lib/statMarks";
import { statAxisSeed } from "../../lib/originStatAxes";
import { categoryAxisLayout } from "./statRenderAxes";
import { axisStyleOf } from "./statDrawMarks";
import { withCells } from "./statStageMarks";
import type { StatDrawData } from "./statRender";

const CELLS = ["Clip 1", "Clip 1", "Clip 1", "Clip 2", "Clip 2", "Clip 2"];
const box = (n: number, extra: object = {}) =>
  ({ mode: "box", boxes: Array.from({ length: n }, (_, i) => ({ label: `c${i}` })), valueLabel: "v", groupLabel: "channel", ...extra }) as unknown as StatDrawData;

describe("Origin's merged tick-label cells", () => {
  it("merge equal neighbours into one outer run and blank the inner tier", () => {
    const t = cellTiers(CELLS);
    expect(t.runs).toEqual([{ label: "Clip 1", first: 0, last: 2 }, { label: "Clip 2", first: 3, last: 5 }]);
    expect(t.inner).toEqual(["", "", "", "", "", ""]);
    expect(t.pairs[4]).toEqual(["Clip 2", ""]);
  });

  it("lay out as a tiered axis on screen, and as the export's tiers on the wire", () => {
    const layout = categoryAxisLayout(["B", "C", "D", "E", "F", "G"], { cells: CELLS });
    expect(layout.tiers?.map((r) => r.label)).toEqual(["Clip 1", "Clip 2"]);
    expect(layout.lines.flat().every((l) => l === "")).toBe(true);
    const marks = { labelRotation: 0, labelWrap: false } as never;
    const wire = axisStyleWire(marks, ["B", "C", "D", "E", "F", "G"], null, CELLS);
    expect(wire.tiered).toBe(true);
    expect(wire.tiers).toEqual(cellTiers(CELLS).pairs);
    expect(axisStyleWire(marks, ["B", "C"], null, CELLS).tiered).toBe(false); // another box count: the names
  });

  it("are stamped on a draw only when there is one per drawn group on a full axis", () => {
    const ex = { tickLabels: CELLS, subPos: [0, 1, 2, 0, 1, 2] };
    expect(withCells(box(6), ex)).toMatchObject({ cellLabels: CELLS, colorLevels: [0, 1, 2, 0, 1, 2] });
    expect(withCells(box(5), ex)).not.toHaveProperty("cellLabels");
    expect(withCells(box(5), ex)).not.toHaveProperty("colorLevels");
    expect(withCells(box(6), undefined)).not.toHaveProperty("cellLabels");
    const gap = box(6, { slots: [{ group: null }, { group: 0 }] });
    expect(withCells(gap, ex)).not.toHaveProperty("cellLabels");
    expect(axisStyleOf(withCells(box(6), ex)).cells).toEqual(CELLS);
  });

  it("are kept by the saved-picks cleaner only when well formed", () => {
    expect(cleanDist2Extra({ tickLabels: CELLS }).tickLabels).toEqual(CELLS);
    expect(cleanDist2Extra({ tickLabels: ["a"] }).tickLabels).toBeUndefined();
    expect(cleanDist2Extra({ tickLabels: ["a", ""] }).tickLabels).toBeUndefined();
    expect(cleanDist2Extra({ tickLabels: ["a", 3] }).tickLabels).toBeUndefined();
    expect(cleanDist2Extra({ subPos: [0, 1, 2] }).subPos).toEqual([0, 1, 2]);
    expect(cleanDist2Extra({ subPos: [0, -1] }).subPos).toBeUndefined();
  });

  it("seed a box, violin and strip page's picks and no other kind's", () => {
    const fig = { stat_tick_labels: CELLS, x_title: "", y_title: "", y_from: 0, y_to: 1, y_log: false } as never;
    expect(statAxisSeed(fig, "box", undefined).dist2Extra?.tickLabels).toEqual(CELLS);
    expect(statAxisSeed(fig, "strip", undefined).dist2Extra?.tickLabels).toEqual(CELLS);
    expect(statAxisSeed(fig, "histogram", undefined).dist2Extra?.tickLabels).toBeUndefined();
    const grouped = { ...(fig as object), stat_groups: [0, 0, 0, 1, 1, 1] } as never;
    expect(statAxisSeed(grouped, "box", undefined).dist2Extra?.subPos).toEqual([0, 1, 2, 0, 1, 2]);
    expect(statAxisSeed(fig, "box", undefined).dist2Extra?.subPos).toBeUndefined();
  });
});
