import { describe, expect, it } from "vitest";

import { displayGridShape, gridTracks, MAX_CELL_TALL, MAX_CELL_WIDE, MIN_CELL_W } from "./panelGridFit";

describe("displayGridShape", () => {
  it("keeps the saved shape when the cells fit or the window is not measured", () => {
    expect(displayGridShape("row", 3, 0)).toEqual({ rows: 1, cols: 3, wrapped: false });
    expect(displayGridShape("row", 3, 3 * MIN_CELL_W + 20)).toEqual({ rows: 1, cols: 3, wrapped: false });
    expect(displayGridShape("column", 6, 100)).toEqual({ rows: 6, cols: 1, wrapped: false });
    expect(displayGridShape("grid", 4, 2 * MIN_CELL_W + 20)).toEqual({ rows: 2, cols: 2, wrapped: false });
  });
  it("wraps a row that is too narrow into more rows, in order", () => {
    expect(displayGridShape("row", 6, 330)).toEqual({ rows: 3, cols: 2, wrapped: true });
    expect(displayGridShape("row", 12, 330)).toEqual({ rows: 6, cols: 2, wrapped: true });
    expect(displayGridShape("row", 5, 260)).toEqual({ rows: 3, cols: 2, wrapped: true });
  });
  it("narrows a grid too, and falls to one column in a very narrow window", () => {
    expect(displayGridShape("grid", 9, 260)).toEqual({ rows: 5, cols: 2, wrapped: true });
    expect(displayGridShape("row", 4, 60)).toEqual({ rows: 4, cols: 1, wrapped: true });
  });
  it("never needs more columns than cells", () => {
    expect(displayGridShape("row", 1, 40)).toEqual({ rows: 1, cols: 1, wrapped: false });
  });
});

describe("displayGridShape in a window of known height", () => {
  const aspect = (g: { rows: number; cols: number }, w: number, h: number): number => (Math.max(140, (h - 8 - (g.rows - 1) * 4) / g.rows)) / ((w - 8 - (g.cols - 1) * 4) / g.cols);
  it("re-grids six tall slivers in a very wide window", () => {
    const g = displayGridShape("row", 6, 2400, 700);
    expect(g.wrapped).toBe(true);
    expect(g.cols).toBeLessThan(6);
    expect(aspect(g, 2400, 700)).toBeLessThanOrEqual(MAX_CELL_TALL);
    expect(aspect(g, 2400, 700)).toBeGreaterThan(1 / MAX_CELL_WIDE);
  });
  it("re-grids six slivers in a 1280 x 720 window too", () => {
    const g = displayGridShape("row", 6, 1270, 600);
    expect(g).toEqual({ rows: 2, cols: 3, wrapped: true });
  });
  it("re-grids a column of strips in a wide window", () => {
    const g = displayGridShape("column", 6, 2400, 700);
    expect(g.cols).toBeGreaterThan(1);
    expect(aspect(g, 2400, 700)).toBeLessThanOrEqual(MAX_CELL_TALL);
  });
  it("keeps a shape whose cells are already near the plot's own", () => {
    expect(displayGridShape("grid", 6, 1200, 500)).toEqual({ rows: 2, cols: 3, wrapped: false });
    expect(displayGridShape("row", 3, 1200, 400)).toEqual({ rows: 1, cols: 3, wrapped: false });
  });
  it("keeps one cell and an unmeasured height as saved", () => {
    expect(displayGridShape("row", 1, 2400, 700)).toEqual({ rows: 1, cols: 1, wrapped: false });
    expect(displayGridShape("row", 6, 2400, 0)).toEqual({ rows: 1, cols: 6, wrapped: false });
  });
});

describe("gridTracks", () => {
  it("gives every track a readable least size", () => {
    expect(gridTracks({ rows: 3, cols: 2 })).toEqual({
      gridTemplateColumns: `repeat(2, minmax(${MIN_CELL_W}px, 1fr))`,
      gridTemplateRows: "repeat(3, minmax(140px, 1fr))",
    });
  });
});
