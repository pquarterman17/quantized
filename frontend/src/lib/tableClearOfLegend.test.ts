import { describe, expect, it } from "vitest";

import { clearOfLegend } from "./tableClearOfLegend";

const frame = { width: 300, height: 200 };
const points = { x: [0, 1, 2, 3, 4, 5], y: [0, 1, 2, 3, 4, 5] };

describe("clearOfLegend", () => {
  it("leaves a table that is already clear of the legend", () => {
    expect(clearOfLegend([0.6, 0.05, 0.3, 0.3], { x0: 0, y0: 140, x1: 80, y1: 200 }, frame, points)).toEqual([0.6, 0.05, 0.3, 0.3]);
  });

  it("moves a table off the legend to a place clear of it, keeping its size", () => {
    const legend = { x0: 150, y0: 0, x1: 300, y1: 100 }; // the legend sits on the table's place
    const at = clearOfLegend([0.6, 0.05, 0.3, 0.3], legend, frame, points);
    expect([at[2], at[3]]).toEqual([0.3, 0.3]);
    const l = at[0] * frame.width, t = at[1] * frame.height;
    const apart = l + at[2] * frame.width <= legend.x0 || l >= legend.x1 || t + at[3] * frame.height <= legend.y0 || t >= legend.y1;
    expect(apart).toBe(true);
  });

  it("keeps the place when no place is clear (the legend fills the plot)", () => {
    expect(clearOfLegend([0.6, 0.05, 0.3, 0.3], { x0: 0, y0: 0, x1: 300, y1: 200 }, frame, points)).toEqual([0.6, 0.05, 0.3, 0.3]);
  });
});
