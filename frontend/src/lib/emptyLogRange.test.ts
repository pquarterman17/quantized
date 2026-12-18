import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { emptyLogRange } from "./uplotErrorRange";

describe("emptyLogRange", () => {
  const call = (r: Pick<uPlot.Scale, "range">, min: number | null, max: number | null) =>
    (r.range as uPlot.Range.Function)({} as uPlot, min as number, max as number, "y2");
  it("keeps a 1..10 frame on a log axis with no data range", () => {
    expect(call(emptyLogRange({}, "log"), null, null)).toEqual([1, 10]);
  });
  it("delegates to the given range when there is data", () => {
    const base = { range: () => [3, 4] as [number, number] };
    expect(call(emptyLogRange(base, "log"), 1, 2)).toEqual([3, 4]);
  });
  it("leaves a linear axis exactly as it was", () => {
    const base = {};
    expect(emptyLogRange(base, "linear")).toBe(base);
  });
});
