import { describe, expect, it } from "vitest";

import { resolveStatMarks } from "../../lib/statMarks";
import { drawPageMarks } from "./statDrawPageMarks";
import { fillHex, fillsWire, legendFills } from "./statLegendFills";
import { entryWidthPx, outsideRowsPx } from "./statLegendFit";
import type { PageMarks } from "./statPageMarks";
import type { StatDrawData } from "./statRender";

const labels = ["80 km/h", "100 km/h", "120 km/h"];

/** Six boxes, two of each colour level, named like the page's columns (`B` .. `G`); `looks` is the page's `statMarks.box.seriesLooks`. */
function boxDraw(looks: unknown): StatDrawData {
  const pm: PageMarks = { legend: labels.map((label, level) => ({ label, level })), stars: [], brackets: [], note: null, slots: 6 };
  const boxes = "BCDEFG".split("").map((label) => ({ label, n: 10, whislo: 0, q1: 1, med: 2, q3: 3, whishi: 4, mean: 2, fliers: [] }));
  const marks = resolveStatMarks("box", looks ? { seriesLooks: looks } : null);
  return { mode: "box", boxes, marks, colorLevels: [0, 1, 2, 0, 1, 2], view: { y: [-1, 5] }, pageMarks: pm, showLegend: true } as unknown as StatDrawData;
}
const LOOKS = { "*": { fillColor: "#403990", fillAlpha: 1 }, C: { fillColor: "#80A6E2" }, D: { fillColor: "#FBDD85", fillAlpha: 0.5 } };

describe("the colour key shows the colour its boxes are drawn in", () => {
  it("each entry takes the fill of the first box at its level (the page's own looks), the alpha below full opacity", () => {
    expect(legendFills(boxDraw(LOOKS) as never)).toEqual(["#403990", "#80a6e2", "#fbdd8580"]);
  });

  it("a page with no look of its own keeps the palette's level colours (no fills)", () => {
    expect(legendFills(boxDraw(null) as never)).toEqual([]);
    expect(fillsWire(boxDraw(null) as never)).toEqual({});
  });

  it("the export request carries the same fills, only when some entry has one", () => {
    expect(fillsWire(boxDraw(LOOKS) as never)).toEqual({ color_legend_fills: ["#403990", "#80a6e2", "#fbdd8580"] });
  });

  it("a fill is #rrggbb, with its alpha below full opacity as the last byte", () => {
    expect(fillHex("#112233", 1)).toBe("#112233");
    expect(fillHex("#112233", 0.25)).toBe("#11223340");
  });

  it("the screen's swatches are painted in the fills", () => {
    const fills: string[] = [];
    const ctx = {
      save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, strokeRect() {}, fillText() {}, fillRect(this: { fillStyle: string }) { fills.push(this.fillStyle); },
      measureText: (t: string) => ({ width: t.length * 6 }), fillStyle: "",
    } as unknown as CanvasRenderingContext2D;
    drawPageMarks(ctx, { x: 60, y: 100, w: 400, h: 300 }, boxDraw(LOOKS) as never, (v) => 100 + 300 - ((v + 1) / 6) * 300, [-1, 5], "#000");
    expect(fills.slice(0, 3)).toEqual(["#403990", "#80a6e2", "#fbdd8580"]);
  });
});

describe("an entry is wide enough for its text and a gap", () => {
  const width10 = (t: string) => t.length * 6; // the text's width at 10 px
  it("grows with the legend's text size, so a bigger legend font never overruns its frame", () => {
    const at11 = entryWidthPx(labels, width10, 11);
    const at16 = entryWidthPx(labels, width10, 16);
    expect(at16).toBeGreaterThan(at11);
    expect(at11).toBeGreaterThanOrEqual(20 + 7 * 6 * 1.1 + 16 - 1e-6); // swatch lead + the widest text ("100 km/h") + the gap before the next entry
  });

  it("puts fewer entries in a row as the text grows", () => {
    expect(outsideRowsPx(labels, 300, width10, 11)).toBeLessThanOrEqual(outsideRowsPx(labels, 300, width10, 24));
    expect(outsideRowsPx(labels, 3000, width10, 11)).toBe(1);
  });
});
