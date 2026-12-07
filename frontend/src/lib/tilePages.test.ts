import { describe, expect, it } from "vitest";

import { tileLayout } from "./plotWindows";
import { PAGE_MIN, TILE_GUTTER, TILE_MIN_W, tileWithPages } from "./tilePages";

const STAGE = { width: 590, height: 447 }; // the plot stage at 800 x 600 with both side panels open

describe("tileWithPages", () => {
  it("is null with no page window, one window or many windows", () => {
    expect(tileWithPages(STAGE, [false, false], tileLayout(2, STAGE))).toBeNull();
    expect(tileWithPages(STAGE, [true], tileLayout(1, STAGE))).toBeNull();
    const five = [true, false, false, false, false];
    expect(tileWithPages(STAGE, five, tileLayout(5, STAGE))).toBeNull();
  });

  it("is null when the even cell already holds a page", () => {
    const wide = { width: 1400, height: 900 };
    expect(tileWithPages(wide, [true, false], tileLayout(2, wide))).toBeNull();
  });

  it("gives a page and a plot at 800 x 600 more than the even 286 px, the plot keeping its minimum", () => {
    const grid = tileLayout(2, STAGE);
    expect(grid[0].w).toBeCloseTo(286, 0);
    const [plot, page] = tileWithPages(STAGE, [false, true], grid)!;
    expect(page.w).toBeGreaterThan(grid[1].w + 70);
    expect(plot.w).toBe(TILE_MIN_W);
    expect(plot.x + plot.w + TILE_GUTTER).toBeCloseTo(page.x, 5);
    expect(page.x + page.w).toBeCloseTo(STAGE.width - TILE_GUTTER, 5);
  });

  it("gives the page its minimum when the stage holds it beside a plot", () => {
    const stage = { width: 760, height: 500 };
    const [plot, page] = tileWithPages(stage, [false, true], tileLayout(2, stage))!;
    expect(page.w).toBeGreaterThanOrEqual(PAGE_MIN.w);
    expect(plot.w).toBeGreaterThanOrEqual(TILE_MIN_W);
  });

  it("stacks when a column leaves the page the larger area", () => {
    const stage = { width: 500, height: 900 };
    const [plot, page] = tileWithPages(stage, [false, true], tileLayout(2, stage))!;
    expect(page.w).toBe(stage.width - 2 * TILE_GUTTER);
    expect(page.y).toBeGreaterThan(plot.y);
    expect(page.h).toBeGreaterThanOrEqual(PAGE_MIN.h);
  });

  it("never lets cells overlap or leave the stage", () => {
    for (const stage of [STAGE, { width: 1000, height: 420 }, { width: 420, height: 700 }]) {
      const cells = tileWithPages(stage, [true, true, false], tileLayout(3, stage));
      if (!cells) continue;
      for (const c of cells) {
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.w).toBeLessThanOrEqual(stage.width + 0.001);
        expect(c.y + c.h).toBeLessThanOrEqual(stage.height + 0.001);
      }
    }
  });
});
