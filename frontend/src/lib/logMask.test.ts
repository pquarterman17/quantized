import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { maskNonPositiveOnLog } from "./logMask";

const opts = (scales: Record<string, { distr?: number }>, series: string[]): uPlot.Options =>
  ({ width: 1, height: 1, scales, series: [{}, ...series.map((scale) => ({ scale }))] }) as unknown as uPlot.Options;

describe("maskNonPositiveOnLog", () => {
  it("makes a non-positive value on a log Y a gap, and leaves a linear series alone", () => {
    const data: uPlot.AlignedData = [[1, 2, 3, 4], [5, 0, 3, -1], [0, 1, 2, 3]];
    const out = maskNonPositiveOnLog(data, opts({ x: {}, y: { distr: 3 }, y2: {} }, ["y", "y2"]));
    expect(Array.from(out[1] as number[])).toEqual([5, null, 3, null]);
    expect(out[2]).toBe(data[2]); // the linear series keeps its zero
    expect(out[0]).toBe(data[0]);
    expect(Array.from(data[1] as number[])).toEqual([5, 0, 3, -1]); // the input is not mutated
  });

  it("follows a series onto its own y2 log axis", () => {
    const data: uPlot.AlignedData = [[1, 2], [1, 1], [0, 4]];
    const out = maskNonPositiveOnLog(data, opts({ x: {}, y: {}, y2: { distr: 3 } }, ["y", "y2"]));
    expect(out[1]).toBe(data[1]);
    expect(Array.from(out[2] as number[])).toEqual([null, 4]);
  });

  it("a non-positive X on a log X axis gaps that row in every series", () => {
    const data: uPlot.AlignedData = [[0, 1, 2], [3, 4, 5], [6, 7, 8]];
    const out = maskNonPositiveOnLog(data, opts({ x: { distr: 3 }, y: {} }, ["y", "y"]));
    expect(Array.from(out[1] as number[])).toEqual([null, 4, 5]);
    expect(Array.from(out[2] as number[])).toEqual([null, 7, 8]);
  });

  it("returns the very same data when nothing is hidden", () => {
    const data: uPlot.AlignedData = [[1, 2], [3, 4]];
    expect(maskNonPositiveOnLog(data, opts({ x: {}, y: { distr: 3 } }, ["y"]))).toBe(data);
    expect(maskNonPositiveOnLog(data, opts({ x: {}, y: {} }, ["y"]))).toBe(data);
  });
});
