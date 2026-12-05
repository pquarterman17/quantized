import { describe, expect, it } from "vitest";

import { gridIssue, guessGrid, layoutGrid, parseRatios, type GridSpec } from "./panelGridLayout";
import type { PlaceRect } from "./panelPlace";

const spec = (o: Partial<GridSpec> = {}): GridSpec => ({ rows: 2, cols: 2, rowRatios: [1, 1], colRatios: [1, 1], gapX: 0.1, gapY: 0.1, margin: { left: 0.1, top: 0.1, right: 0.1, bottom: 0.1 }, ...o });
const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

describe("layoutGrid", () => {
  it("lays equal tracks out with gaps and margins", () => {
    const r = layoutGrid(spec(), [{ row: 0, col: 0, rowSpan: 1, colSpan: 1 }, { row: 1, col: 1, rowSpan: 1, colSpan: 1 }]);
    close(r[0], [0.1, 0.1, 0.35, 0.35]);
    close(r[1], [0.55, 0.55, 0.35, 0.35]);
  });
  it("splits the room by the ratios", () => {
    const r = layoutGrid(spec({ colRatios: [1, 3], gapX: 0 }), [{ row: 0, col: 0, rowSpan: 1, colSpan: 1 }, { row: 0, col: 1, rowSpan: 1, colSpan: 1 }]);
    close(r[0], [0.1, 0.1, 0.2, 0.35]);
    close(r[1], [0.3, 0.1, 0.6, 0.35]);
  });
  it("a spanning panel covers its tracks and the gap between them", () => {
    const r = layoutGrid(spec(), [{ row: 0, col: 0, rowSpan: 1, colSpan: 2 }]);
    close(r[0], [0.1, 0.1, 0.8, 0.35]);
    const tall = layoutGrid(spec(), [{ row: 0, col: 1, rowSpan: 2, colSpan: 1 }]);
    close(tall[0], [0.55, 0.1, 0.35, 0.8]);
  });
});

describe("gridIssue", () => {
  const one = { row: 0, col: 0, rowSpan: 1, colSpan: 1 };
  it("accepts a sound grid", () => expect(gridIssue(spec(), [one])).toBeNull());
  it("refuses overlap, reaching out, bad ratios and no room", () => {
    expect(gridIssue(spec(), [one, { ...one, colSpan: 2 }])).toMatch(/overlaps/);
    expect(gridIssue(spec(), [{ ...one, col: 1, colSpan: 2 }])).toMatch(/past the grid/);
    expect(gridIssue(spec({ colRatios: [1, 0] }), [one])).toMatch(/positive/);
    expect(gridIssue(spec({ gapX: 0.9 }), [one])).toMatch(/no room/);
    expect(gridIssue(spec({ rows: 13, rowRatios: Array(13).fill(1) }), [one])).toMatch(/1 to 12/);
  });
});

describe("guessGrid", () => {
  it("reads rows, columns and a spanning panel off the frames, and lays them back where they were", () => {
    const rects: PlaceRect[] = [[0.1, 0.1, 0.35, 0.35], [0.55, 0.1, 0.35, 0.8], [0.1, 0.55, 0.35, 0.35]];
    const g = guessGrid(rects);
    expect([g.spec.rows, g.spec.cols]).toEqual([2, 2]);
    expect(g.cells[1]).toMatchObject({ col: 1, row: 0, rowSpan: 2, colSpan: 1 });
    expect(gridIssue(g.spec, g.cells)).toBeNull();
    layoutGrid(g.spec, g.cells).forEach((r, i) => close(r, rects[i]));
  });
  it("is a one-cell grid for no panels", () => expect(guessGrid([]).cells).toEqual([]));
});

describe("parseRatios", () => {
  it("reads n positive numbers", () => {
    expect(parseRatios("1, 2;3", 3)).toEqual([1, 2, 3]);
    expect(parseRatios("1, 2", 3)).toBeNull();
    expect(parseRatios("1, -2", 2)).toBeNull();
  });
});
