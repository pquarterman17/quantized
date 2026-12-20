import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { isolatedPoints } from "./uplotSeries";

const plot = (y: (number | null | undefined)[]) => ({ data: [y.map((_v, i) => i), y] }) as unknown as uPlot;

describe("isolatedPoints across filler", () => {
  it("does not mark joined points when the rows between them are filler (undefined)", () => {
    expect(isolatedPoints(plot([1, undefined, 2, undefined, 3]), 1)).toBeNull();
  });
  it("still marks a point between real gaps, and a lone point beside filler", () => {
    expect(isolatedPoints(plot([1, null, 2, null, 3]), 1)).toEqual([0, 2, 4]);
    expect(isolatedPoints(plot([undefined, 5, undefined]), 1)).toEqual([1]);
  });
});
