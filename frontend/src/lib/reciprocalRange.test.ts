// A reciprocal axis ranges on the canvas as in the export: marker room in 1/x, flat data by ratio.
// The numbers are the export's: `tests/test_export_reciprocal_range.py` asserts the same.
import uPlot from "uplot";
import { beforeAll, describe, expect, it } from "vitest";

import { padForRadiusReciprocal, padMarkerScales } from "./bubblePad";
import type { PlotPayload } from "./plotdata";
import { reciprocalTransform } from "./reciprocal";
import { fullYExtents, positiveRule, provideUplotRanges } from "./uplotErrorRange";
import { padXDomain } from "./uplotXRange";

beforeAll(() => provideUplotRanges(uPlot));

describe("reciprocal marker room", () => {
  it.each([
    [[1, 20.5, 1, 20.5, 12.5, 400], [0.9692671394868412, 58.5714285461023]],
    [[1, 820, 1, 820, 12.5, 400], [0.9677800070885774, 8200]],
    [[1, 20.5, 1, 20.5, 0, 400], [1, 20.5]],
  ] as const)("matches the export for %j", ([lo, hi, dmin, dmax, r, px], [a, b]) => {
    const got = padForRadiusReciprocal(lo, hi, dmin, dmax, r, px);
    expect(got[0]).toBeCloseTo(a, 10);
    expect(got[1]).toBeCloseTo(b, 8);
  });

  it("is what an autoscaled reciprocal scale with markers uses", () => {
    const scales: uPlot.Scales = { x: { distr: 100, fwd: reciprocalTransform, bwd: reciprocalTransform } };
    padMarkerScales(scales);
    const u = {
      series: [{}, { show: true, points: { show: true, size: 21 } }],
      data: [[1, 20.5], [1, 2]],
      scales,
      width: 480,
      height: 300,
    } as unknown as uPlot;
    const range = scales.x.range as uPlot.Range.Function;
    // radius 21 / 2 + 2 px clear on a 400 px axis: the first row above.
    expect(range(u, 1, 20.5, "x")[0]).toBeCloseTo(0.9692671394868412, 10);
    expect(range(u, 1, 20.5, "x")[1]).toBeCloseTo(58.5714285461023, 8);
  });
});

describe("flat or windowed data on a reciprocal axis", () => {
  const payload = { data: [[1, 2, 3], [3, 3, 3]], series: [{ label: "a" }] } as unknown as PlotPayload;

  it.each([false, true])("pads a constant y = 3 by ratio (row window: %s)", (exact) => {
    const got = fullYExtents(payload, undefined, 0, positiveRule("reciprocal"), null, exact);
    expect(got?.[0]).toBeCloseTo(3 / 1.1, 12);
    expect(got?.[1]).toBeCloseTo(3.3, 12);
  });

  it("keeps uPlot's decade view for a constant log axis", () => {
    expect(fullYExtents(payload, undefined, 0, positiveRule("log"))).toEqual(uPlot.rangeLog(3, 3, 10, false));
  });

  it("pads a flat x by ratio too", () => {
    expect(padXDomain([3, 3], positiveRule("reciprocal"))).toEqual([3 / 1.1, 3 * 1.1]);
  });
});
