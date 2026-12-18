import { describe, expect, it } from "vitest";

import { logOffSeries } from "./logOffSeries";
import type { PlotPayload } from "./plotdata";

const payload = (data: (number | null)[][]) => ({ data, series: data.slice(1).map((_, i) => ({ label: `s${i}` })) }) as unknown as PlotPayload;
const view = { xScale: "linear", yScale: "log", y2Scale: null, y2Keys: [1] as number[] };

describe("logOffSeries", () => {
  const p = payload([[1, 2, 3], [1, 10, 100], [-1, -2, -3]]);
  it("marks an all-negative Y2 curve that inherits log from Y", () => {
    expect(logOffSeries(p, [0, 1], view)).toEqual([false, true]);
  });
  it("an explicit linear Y2 draws it", () => {
    expect(logOffSeries(p, [0, 1], { ...view, y2Scale: "linear" })).toBeNull();
  });
  it("a curve with some positive points is still drawn; a linear plot marks nothing", () => {
    expect(logOffSeries(payload([[1, 2], [-1, 5]]), [0], { ...view, y2Keys: [] })).toBeNull();
    expect(logOffSeries(p, [0, 1], { ...view, yScale: "linear" })).toBeNull();
  });
  it("a non-positive X on a log X axis leaves nothing to draw", () => {
    expect(logOffSeries(payload([[-1, 0], [5, 6]]), [0], { ...view, xScale: "log", yScale: "linear", y2Keys: [] })).toEqual([true]);
  });
});
