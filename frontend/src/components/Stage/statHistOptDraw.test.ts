// The histogram draw under the opt-in options: the response mapping, what the painter draws (the Y title, the right axis,
// the cumulative points, the legend), the plot area's right margin, the export wire, and that a plain draw is unchanged.
import { describe, expect, it } from "vitest";

import { draw, plotRect, type StatDrawData } from "./statRender";
import { optionsDraw } from "./statHistOptDraw";
import { stackWire } from "./statHistMulti";
import { noteLines } from "./statHistNote";
import { drawNote } from "./statDrawNote";
import { drawLegendRow, legendRowHeight } from "./statLegendFont";

const RESPONSE = {
  edges: [0, 5, 10], height: "percent", note: "1 value outside 0 to 10 is not shown",
  series: [
    { counts: [60, 40], cumulative: [0, 60, 100] },
    { counts: [20, 80], cumulative: [0, 20, 100] },
  ],
  fit: { dist: "gamma", x: [0, 10], pdf: [1, 2], note: "gamma fit: a = 2" },
};
type Hist = Extract<StatDrawData, { mode: "histogram" }>;
const hist = (d: StatDrawData): Hist => {
  if (d.mode !== "histogram") throw new Error("expected a histogram draw");
  return d;
};

function paint(d: StatDrawData) {
  const texts: string[] = [];
  const arcs: number[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "fillText") return (t: string) => texts.push(t);
      if (k === "arc") return (...a: number[]) => arcs.push(a);
      if (k === "measureText") return () => ({ width: 10 });
      return () => {};
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
  return { texts, arcs };
}

describe("optionsDraw", () => {
  it("maps the response and stamps the options for the export", () => {
    const d = hist(optionsDraw(RESPONSE, ["a", "b"], "v", { height: "percent", cumulative: true }));
    expect(d.edges).toEqual([0, 5, 10]);
    expect(d.series?.map((s) => s.counts)).toEqual([[60, 40], [20, 80]]);
    expect(d.yCaption).toBe("Percent");
    expect(d.note).toBe("1 value outside 0 to 10 is not shown; gamma fit: a = 2");
    expect(d.cumulative).toEqual({ lines: [[0, 60, 100], [0, 20, 100]], names: ["a", "b"] });
    expect(d.fit?.pdf).toEqual([1, 2]);
  });
  it("draws no cumulative lines unless asked, and a lone histogram has no series list", () => {
    const d = hist(optionsDraw({ ...RESPONSE, series: [RESPONSE.series[0]] }, ["a"], "v", { fixed: { width: 5 } }));
    expect(d.cumulative).toBeUndefined();
    expect(d.series).toBeUndefined();
    expect(d.yCaption).toBeUndefined(); // no height set: the stage's own caption
  });
});

describe("painter and plot area", () => {
  const cum = hist(optionsDraw({ ...RESPONSE, fit: undefined, note: null }, ["a", "b"], "v", { height: "percent", cumulative: true }));
  it("titles the Y axis by the height, draws the right axis 0 to 100 and a point at every bin end of every series", () => {
    const { texts, arcs } = paint(cum);
    expect(texts).toContain("Percent");
    expect(texts).toContain("100%");
    expect(texts).toContain("Cumulative %");
    expect(arcs).toHaveLength(6); // 2 series x (2 bins + the first edge)
    expect(texts.filter((t) => t === "Cumulative %")).toHaveLength(2); // the right axis title and ONE legend key for both lines
  });
  it("makes room on the right only when the line is drawn", () => {
    const plain = hist(optionsDraw({ ...RESPONSE, fit: undefined, note: null }, ["a", "b"], "v", { height: "percent" }));
    expect(plotRect(600, 400, cum).w).toBeLessThan(plotRect(600, 400, plain).w);
    expect(plotRect(600, 400, { ...cum, stack: true }).w).toBe(plotRect(600, 400, plain).w);
  });
  it("leaves a plain draw as it was: caption 'count', no right axis, no legend", () => {
    const { texts, arcs } = paint({ mode: "histogram", edges: [0, 1, 2], counts: [3, 1], density: false, valueLabel: "v" });
    expect(texts).toContain("count");
    expect(texts).not.toContain("Cumulative %");
    expect(arcs).toHaveLength(0);
  });
});

describe("export wire", () => {
  it("carries the options on dist3, the Y title and the lone column's name", () => {
    const lone = hist(optionsDraw({ ...RESPONSE, series: [RESPONSE.series[0]] }, ["a"], "v", { fixed: { width: 5, closed: "right" }, height: "percent", cumulative: true }));
    const w = stackWire(lone);
    expect(w.dist3).toMatchObject({ type: "stack", stack: false, fixed: { width: 5, closed: "right" }, height: "percent", cumulative: true });
    expect(w.y_label).toBe("Percent");
    expect(w.labels).toEqual(["v"]);
  });
  it("drops the cumulative line from a stacked draw, whose server refuses it, and keeps the 100 % title", () => {
    const d = { ...hist(optionsDraw(RESPONSE, ["a", "b"], "v", { height: "count", cumulative: true })), stack: true, percent: true };
    const w = stackWire(d);
    expect(w.dist3).toMatchObject({ type: "stack", stack: true, percent: true, height: "count" });
    expect((w.dist3 as { cumulative?: boolean }).cumulative).toBeUndefined();
    expect(w.y_label).toBe("percent");
  });
  it("sends nothing new for a draw made with no option", () => {
    expect(stackWire({ mode: "histogram", edges: [0, 1], counts: [1], density: false, valueLabel: "v" })).toEqual({});
  });
});

describe("the note and the legend place", () => {
  const base = hist(optionsDraw({ ...RESPONSE, fit: undefined, note: null }, ["a", "b"], "v", { height: "percent", cumulative: true }));
  const note1 = "1 value outside 0 to 10 is not shown";
  const note2 = "7 values outside 0 to 14 are not shown and left out of the fit\ngamma fit: a = 3.48464, loc = 0, scale = 1.67848";
  it("leaves the plot room for one, two and wrapped lines, wide and narrow, and none without a note", () => {
    for (const w of [1100, 700]) {
      const none = plotRect(w, 600, base);
      const one = plotRect(w, 600, { ...base, note: note1 });
      const two = plotRect(w, 600, { ...base, note: note2 });
      expect(one.h).toBeLessThan(none.h);
      expect(two.h).toBeLessThan(one.h);
      expect(noteLines(note2, w, one.t!).length).toBeGreaterThanOrEqual(2);
    }
    expect(noteLines(note2, 700, plotRect(700, 600, base).t!).every((l) => l.length <= Math.floor(684 / (0.6 * plotRect(700, 600, base).t!.tick)))).toBe(true);
  });
  it("paints the note below the X title, inside the canvas, and the stage's card carries none", () => {
    const { texts } = paint({ ...base, note: note1 });
    expect(texts).toContain(note1);
    expect(drawNote({ ...base, note: note1 })).toBeNull();
  });
  it("puts a cumulative line's legend in one row above the frame, left-aligned, in the room the top margin reserves", () => {
    const xs: number[] = [];
    const ys: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, k: string) => (k === "fillRect" ? (x: number, y: number) => (xs.push(x), ys.push(y)) : k === "measureText" ? () => ({ width: 40 }) : () => {}),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const rect = { x: 60, y: 80, w: 500, h: 300 };
    drawLegendRow(ctx, rect, [{ label: "v", color: "red" }, { label: "Cumulative %", color: "teal" }], "#000");
    expect(xs[0]).toBe(60); // left-aligned with the frame
    expect(xs[1]).toBeGreaterThan(xs[0]);
    expect(ys[0]).toBe(ys[1]); // one row
    expect(ys[0]).toBeLessThan(rect.y - 4); // above the frame, below the top of the room
    expect(ys[0]).toBeGreaterThan(rect.y - legendRowHeight() - 4);
    const plain = hist(optionsDraw({ ...RESPONSE, fit: undefined, note: null }, ["a", "b"], "v", { height: "percent" }));
    expect(plotRect(800, 600, base).y - plotRect(800, 600, plain).y).toBe(legendRowHeight()); // the room is reserved
    expect(plotRect(800, 600, { ...base, showLegend: false }).y).toBe(plotRect(800, 600, plain).y); // no legend, no room
    expect(plotRect(800, 600, { ...base, stack: true }).y).toBe(plotRect(800, 600, plain).y); // no line, nothing moves
  });
});
