import { describe, expect, it } from "vitest";

import { displayGridShape, gridTracks, MIN_CELL_W } from "./panelGridFit";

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

describe("gridTracks", () => {
  it("gives every track a readable least size", () => {
    expect(gridTracks({ rows: 3, cols: 2 })).toEqual({
      gridTemplateColumns: `repeat(2, minmax(${MIN_CELL_W}px, 1fr))`,
      gridTemplateRows: "repeat(3, minmax(140px, 1fr))",
    });
  });
});
