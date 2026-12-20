import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { padMarkerScales } from "./bubblePad";
import { provideUplotRanges } from "./uplotErrorRange";

// A plot 400 px wide and 300 px high with one series of 9 px markers (radius 4.5 px).
const SIZE = 9;
const fake = (x: number[], y: (number | null | undefined)[], log = false, markers = true) =>
  ({
    data: [x, y],
    width: 480,
    height: 370,
    bbox: { width: 400, height: 300 },
    series: [{}, { show: true, scale: "y", points: { show: markers, size: SIZE, width: 1 } }],
    scales: { x: { distr: 1 }, y: { distr: log ? 3 : 1, log: 10 } },
  }) as unknown as uPlot;

const room = (lo: number, hi: number, v: number, px: number, log: boolean, side: "lo" | "hi") => {
  const f = log ? Math.log10 : (t: number) => t;
  const per = px / (f(hi) - f(lo));
  return side === "lo" ? (f(v) - f(lo)) * per : (f(hi) - f(v)) * per;
};

provideUplotRanges({
  rangeNum: (min: number, max: number) => [min, max],
  rangeLog: (min: number, max: number) => [min, max],
} as never);

describe("marker room on an autoscaled axis", () => {
  const radius = (SIZE + 1) / 2 + 1; // the marker and its edge, and half the frame line
  it("linear: the first and last markers sit fully inside the frame, on x and y", () => {
    const x = [0, 1, 2, 3];
    const y = [5, 7, 9, 6];
    const u = fake(x, y);
    const scales = { x: {}, y: {} } as uPlot.Scales;
    padMarkerScales(scales);
    const [xl, xh] = (scales.x.range as uPlot.Range.Function)(u, 0, 3, "x") as [number, number];
    expect(room(xl, xh, 0, 400, false, "lo")).toBeGreaterThanOrEqual(radius - 1e-6);
    expect(room(xl, xh, 3, 400, false, "hi")).toBeGreaterThanOrEqual(radius - 1e-6);
    const [yl, yh] = (scales.y.range as uPlot.Range.Function)(u, 5, 9, "y") as [number, number];
    expect(room(yl, yh, 5, 300, false, "lo")).toBeGreaterThanOrEqual(radius - 1e-6);
    expect(room(yl, yh, 9, 300, false, "hi")).toBeGreaterThanOrEqual(radius - 1e-6);
  });

  it("log: the room is measured in decades (a reading on the detection floor is not cut)", () => {
    const u = fake([1, 2, 3], [6.14e15, 1e17, 6.14e15], true);
    const scales = { x: {}, y: { distr: 3 } } as uPlot.Scales;
    padMarkerScales(scales);
    const [lo, hi] = (scales.y.range as uPlot.Range.Function)(u, 6.14e15, 1e17, "y") as [number, number];
    expect(lo).toBeLessThan(6.14e15);
    expect(room(lo, hi, 6.14e15, 300, true, "lo")).toBeGreaterThanOrEqual(radius - 1e-6);
    expect(room(lo, hi, 1e17, 300, true, "hi")).toBeGreaterThanOrEqual(radius - 1e-6);
  });

  it("reads points.show as uPlot leaves it once the plot is built: a function", () => {
    const u = fake([0, 1, 2], [5, 7, 9]);
    (u.series[1].points as { show: unknown }).show = () => true;
    const scales = { x: {}, y: {} } as uPlot.Scales;
    padMarkerScales(scales);
    const [lo] = (scales.y.range as uPlot.Range.Function)(u, 5, 9, "y") as [number, number];
    expect(lo).toBeLessThan(5);
    (u.series[1].points as { show: unknown }).show = () => false; // the isolated-point filter only: no markers
    expect((scales.y.range as uPlot.Range.Function)(u, 5, 9, "y")).toEqual([5, 9]);
  });

  it("leaves a typed range, a zoom, and a plot without markers alone", () => {
    const fixed = { x: { range: [0, 3] }, y: {} } as unknown as uPlot.Scales;
    padMarkerScales(fixed);
    expect(fixed.x.range).toEqual([0, 3]);
    const typed = { x: {}, y: {} } as uPlot.Scales;
    padMarkerScales(typed, { y: true });
    expect(typed.y.range).toBeUndefined();
    const s = { x: {}, y: {} } as uPlot.Scales;
    padMarkerScales(s);
    const y = s.y.range as uPlot.Range.Function;
    expect(y(fake([0, 1, 2], [5, 7, 9]), 6, 8, "y")).toEqual([6, 8]); // zoomed inside the data
    expect(y(fake([0, 1, 2], [5, 7, 9], false, false), 5, 9, "y")).toEqual([5, 9]); // no markers drawn
  });
});
