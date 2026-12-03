import { describe, expect, it } from "vitest";
import wire from "../../../../tests/fixtures/wire/stat_legend_place.json";
import { cleanLegendBind } from "../../lib/statPageMarks";
import { statAxisSeed } from "../../lib/originStatAxes";
import { outsideRowsPx } from "./statLegendFit";
import { labelWidth } from "./statLabelMetrics";
import { drawPageMarks } from "./statDrawPageMarks";
import { legendBand, legendOutsideRows, legendPlace, pageMarksWire, withPageMarks, type PageMarks } from "./statPageMarks";
import { plotRect, type StatDrawData } from "./statRender";

type Case = (typeof wire.cases)[number];
const domain = wire.domain as [number, number];

/** A box draw whose page marks are the case's (the boxes stand at x = k, one per slot). */
function drawOf(c: Case): StatDrawData {
  const pm: PageMarks = {
    legend: c.labels.map((label, level) => ({ label, level })), stars: c.stars as PageMarks["stars"], brackets: c.brackets as PageMarks["brackets"],
    note: null, slots: c.slots, legendAt: c.at,
  };
  const boxes = c.boxes.map(([whislo, q1, q3, whishi], i) => ({ label: `g${i}`, n: 10, whislo, q1, med: (q1 + q3) / 2, q3, whishi, mean: q1, fliers: [] }));
  return { mode: "box", boxes, view: { y: domain }, pageMarks: pm, showLegend: true } as unknown as StatDrawData;
}

describe("where the colour legend goes (fixture shared with the export)", () => {
  for (const c of wire.cases) {
    it(c.name, () => {
      const d = drawOf(c);
      expect(legendPlace(d as never, domain)).toEqual(c.expect);
    });
  }

  it("posts the decision as legend_loc / legend_at / legend_rows", () => {
    for (const c of wire.cases) {
      const w = pageMarksWire(drawOf(c), domain);
      expect(w.legend_loc).toBe(c.expect.loc);
      expect(w.legend_at).toEqual((c.expect as { at?: unknown }).at);
      expect(w.legend_rows).toBe((c.expect as { rows?: number }).rows);
    }
  });

  it("reserves room above the plot only for a legend that goes outside, as many rows as the plot's width asks", () => {
    for (const c of wire.cases) {
      const d = drawOf(c);
      const outside = (c.expect as { rows?: number }).rows !== undefined;
      expect(legendBand(d, 400) > 0).toBe(outside);
      expect(plotRect(600, 400, d).y).toBe(20 + legendBand(d, 600 - 60 - 20));
    }
    const long = drawOf(wire.cases[3]);
    expect(legendOutsideRows(long, 3000)).toBe(1); // wide: every entry side by side
    expect(legendOutsideRows(long, 150)).toBe(4); // narrow: one column of the four entries, never wider than the plot
    expect(legendBand(long, 150)).toBe(4 * 16 + 8);
    expect(legendOutsideRows(drawOf(wire.cases[0]), 150)).toBe(0); // origin's place: nothing reserved
  });

});

describe("Origin's place for the legend, saved with its binding", () => {
  const ds = { id: "d1", name: "Book1", data: { metadata: { origin_column_names: ["A", "B"], column_comments: { A: "x", B: "x" } } } } as never;
  const fig = (o: object = {}) => ({
    x_title: "", y_title: "", y_from: -1, y_to: 11, y_log: false, stat_group_row: "comments", stat_boxes_at_k: true, legend_labels: ["a", "b"],
    legend_pos: { x: 0.86, y: 7.5 }, curves: ["A", "B"].map((y) => ({ book: "Book1", x: "", y, plotType: "box" })), ...o,
  }) as never;

  it("rides only on a page whose box axis the importer proved", () => {
    expect(statAxisSeed(fig(), "box", undefined, ds).dist2Extra?.legendBind?.at).toEqual({ x: 0.86, y: 7.5 });
    expect(statAxisSeed(fig({ stat_boxes_at_k: undefined }), "box", undefined, ds).dist2Extra?.legendBind?.at).toBeUndefined();
    expect(statAxisSeed(fig({ legend_pos: null }), "box", undefined, ds).dist2Extra?.legendBind?.at).toBeUndefined();
  });

  it("is cleaned: a saved place that is not finite is dropped, the binding kept", () => {
    const bind = { ds: "d1", cols: ["A", "B"], levels: [0, 1] };
    expect(cleanLegendBind({ ...bind, at: { x: 1, y: 2 } }, ["a", "b"])?.at).toEqual({ x: 1, y: 2 });
    expect(cleanLegendBind({ ...bind, at: { x: NaN, y: 2 } }, ["a", "b"])).toEqual(bind);
    expect(cleanLegendBind({ ...bind, at: "here" }, ["a", "b"])).toEqual(bind);
  });

  it("holds only on the axis it was written for: the same columns in order, every box with data", () => {
    const meta = { origin_column_names: ["A", "B"] };
    const draw = { mode: "box", boxes: [] } as unknown as StatDrawData;
    const live = { legendLabels: ["a", "b"], legendBind: { ds: "d1", cols: ["A", "B"], levels: [0, 1], at: { x: 1, y: 2 } } } as never;
    const legend = { legend: [{ label: "a", level: 0 }], legendNote: null };
    const at = (keys: string[], empty = false) =>
      (withPageMarks(draw, live, "d1", legend, keys.map((key) => ({ key })), keys.map(() => empty), meta) as { pageMarks: PageMarks }).pageMarks.legendAt;
    expect(at(["ch:0", "ch:1"])).toEqual({ x: 1, y: 2 });
    expect(at(["ch:1", "ch:0"])).toBeNull(); // reversed
    expect(at(["ch:0"])).toBeNull(); // a dropped column
    expect(at(["ch:0", "ch:1"], true)).toBeNull(); // an empty box
  });
});

describe("the painter draws the legend where the decision put it", () => {
  const rect = { x: 60, y: 100, w: 400, h: 300 };
  const spy = () => {
    const rects: number[][] = [];
    const texts: { text: string; x: number; y: number }[] = [];
    const ctx = {
      save() {}, restore() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText(text: string, x: number, y: number) { texts.push({ text, x, y }); },
      strokeRect: (...a: number[]) => rects.push(a), measureText: (t: string) => ({ width: t.length * 6 }),
    } as unknown as CanvasRenderingContext2D;
    return { ctx, rects, texts };
  };
  const vy = (v: number) => rect.y + rect.h - ((v - domain[0]) / (domain[1] - domain[0])) * rect.h;

  it("at Origin's place: the box's top-left at the data point; outside: in the band above the plot, in the asked rows", () => {
    const at = wire.cases[0];
    const a = spy();
    drawPageMarks(a.ctx, rect, drawOf(at) as never, vy, domain, "#000");
    expect(a.rects[0][0]).toBeCloseTo(60 + ((3.6 - 0.5) / 6) * 400 + 0.5);
    expect(a.rects[0][1]).toBeCloseTo(100 + (1 - 9.5 / 10) * 300 + 0.5);
    const out = wire.cases[3];
    const o = spy();
    drawPageMarks(o.ctx, rect, drawOf(out) as never, vy, domain, "#000");
    const [x, y, , h] = o.rects[0];
    expect(y).toBeLessThan(rect.y - 20); // over the n= captions (the band is above MARGIN.top)
    expect(x).toBeCloseTo(rect.x + 0.5);
    expect(h).toBe(outsideRowsPx(out.labels, rect.w, labelWidth) * 16 + 4); // the rows its width asks for
    expect(o.texts.filter((t) => out.labels.includes(t.text))).toHaveLength(out.labels.length);
  });
});
