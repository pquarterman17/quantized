import { describe, expect, it } from "vitest";

import { noteYTitle, sameBoxes, titleBoxes } from "./pageTitleBoxes";

function host(labels: [string, { left: number; top: number; width: number; height: number }][]): HTMLElement {
  const root = document.createElement("div");
  for (const [text, r] of labels) {
    const el = document.createElement("div");
    el.className = "u-label";
    el.textContent = text;
    el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect;
    root.appendChild(el);
  }
  return root;
}

describe("titleBoxes", () => {
  it("returns each axis title's box relative to the layer", () => {
    const root = host([["RMSE", { left: 510, top: 360, width: 14, height: 100 }]]);
    expect(titleBoxes(root, { left: 200, top: 100 })).toEqual([{ left: 310, top: 260, width: 14, height: 100 }]);
  });
  it("skips an empty title and one with no size", () => {
    const root = host([
      ["", { left: 1, top: 1, width: 10, height: 10 }],
      ["R²", { left: 1, top: 1, width: 0, height: 10 }],
      ["x", { left: 5, top: 5, width: 10, height: 10 }],
    ]);
    expect(titleBoxes(root, { left: 0, top: 0 })).toHaveLength(1);
  });
});

describe("titleBoxes and uPlot's legend", () => {
  it("leaves out the legend rows, which are `.u-label` too", () => {
    const root = host([["RMSE", { left: 5, top: 5, width: 14, height: 90 }]]);
    const legend = document.createElement("table");
    legend.className = "u-legend";
    legend.appendChild(root.firstElementChild!.cloneNode(true));
    (legend.firstElementChild as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, height: 12, right: 50, bottom: 12, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    root.appendChild(legend);
    expect(titleBoxes(root, { left: 0, top: 0 })).toHaveLength(1);
  });
});

describe("a statistics panel's own canvas titles", () => {
  it("are read back with the canvas's place on the page", () => {
    const root = document.createElement("div");
    const canvas = document.createElement("canvas");
    canvas.getBoundingClientRect = () => ({ left: 300, top: 400, width: 200, height: 150, right: 500, bottom: 550, x: 300, y: 400, toJSON: () => ({}) }) as DOMRect;
    root.appendChild(canvas);
    const ctx = { canvas, measureText: (s: string) => ({ width: s.length * 7 }) } as unknown as CanvasRenderingContext2D;
    noteYTitle(ctx, 12, 100, 16, "RMSE"); // 28 px long, centred on y = 100
    expect(titleBoxes(root, { left: 250, top: 380 })).toEqual([{ left: 62, top: 106, width: 16, height: 28 }]);
    noteYTitle(ctx, 12, 100, 16, "R"); // drawn again: replaces, never accumulates
    expect(titleBoxes(root, { left: 250, top: 380 })).toHaveLength(1);
  });
  it("note nothing for a context with no canvas (a test double)", () => {
    expect(() => noteYTitle({ measureText: () => ({ width: 5 }) } as unknown as CanvasRenderingContext2D, 1, 1, 1, "x")).not.toThrow();
  });
});

describe("sameBoxes", () => {
  it("compares to the pixel", () => {
    const a = [{ left: 10.2, top: 5, width: 7, height: 9 }];
    expect(sameBoxes(a, [{ left: 10.4, top: 5, width: 7, height: 9 }])).toBe(true);
    expect(sameBoxes(a, [{ left: 12, top: 5, width: 7, height: 9 }])).toBe(false);
    expect(sameBoxes(a, [])).toBe(false);
  });
});
