import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import type { PlotPayload } from "../../lib/plotdata";
import { atPixel, cursorText } from "./CursorPosition";

describe("atPixel", () => {
  it("prints as many digits as one pixel can tell", () => {
    expect(atPixel(4.523123, 4.533123)).toBe("4.52");
    expect(atPixel(1234.56, 1236.56)).toBe("1235");
    expect(atPixel(2.5e-7, 2.51e-7)).toBe("2.50e-7");
    expect(atPixel(3.2e8, 3.3e8)).toBe("3.2e+8");
  });
  it("a pixel past zero, a flat scale or no value never throws", () => {
    expect(atPixel(0, 0.01)).toBe("0.00");
    expect(atPixel(5, 5)).toBe("5.000");
    expect(atPixel(NaN, 1)).toBe("—");
  });
});

describe("cursorText", () => {
  // 100 x 100 px: x 0..10, y 0..10 (up), y2 0..1000 (up).
  const span: Record<string, number> = { x: 10, y: 10, y2: 1000 };
  const plot = (ori: 0 | 1, show = true) => ({
    data: [[0, 5, 10], [2, 2, 2], [900, 900, 900]],
    scales: { x: { ori }, y: {}, y2: {} }, axes: [],
    series: [{}, { scale: "y", show: true }, { scale: "y2", show }],
    posToIdx: (p: number) => Math.round(p / 50),
    posToVal: (p: number, k: string) => (k === "x" ? p / 10 : ((100 - p) / 100) * span[k]),
    valToPos: (v: number, k: string) => 100 - (v / span[k]) * 100,
  }) as unknown as uPlot;
  const payload = { xUnit: "s", series: [{ label: "Alpha", unit: "V" }, { label: "Beta", unit: "K" }] } as unknown as PlotPayload;

  it("reads x and y with their units on the nearest curve's own axis", () => {
    expect(cursorText(plot(0), payload, 50, 82)).toEqual({ x: "5.0 s", y: "1.8 V", curve: "Alpha" });
    expect(cursorText(plot(0), payload, 50, 12)).toEqual({ x: "5.0 s", y: "880 K", curve: "Beta" });
  });
  it("away from every curve names none, and gives no unit when the curves differ", () => {
    expect(cursorText(plot(0), payload, 50, 50)).toEqual({ x: "5.0 s", y: "5.0", curve: null });
  });
  it("a hidden curve is not near", () => {
    expect(cursorText(plot(0, false), payload, 50, 12)).toEqual({ x: "5.0 s", y: "8.8 V", curve: null });
  });
  it("on a turned plot x runs up the page", () => {
    expect(cursorText(plot(1), payload, 50, 20).x).toBe("2.0 s");
  });
});
