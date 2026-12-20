import { describe, expect, it } from "vitest";

import { chooseOrientation, InkIndex, type LabelBoxes, type Rect } from "./peakLabelFit";
import { curveAt } from "./peakLabelLive";

const frame: Rect = { x0: 0, y0: 0, x1: 400, y1: 300 };
const noInk = new InkIndex([], []);
const at = (x: number): LabelBoxes => ({
  horizontal: { x0: x + 6, y0: 100, x1: x + 60, y1: 120 },
  vertical: { x0: x - 14, y0: 40, x1: x + 6, y1: 98 },
});

describe("chooseOrientation", () => {
  it("writes everything horizontally when every label is clear so", () => {
    const c = chooseOrientation([at(50), at(200)], [0, 1], { ink: noInk, frame });
    expect(c).toMatchObject({ orientation: "horizontal", keep: [true, true], leftOut: 0 });
  });

  it("goes vertical for the whole set when one horizontal label meets another", () => {
    const c = chooseOrientation([at(50), at(80)], [0, 1], { ink: noInk, frame });
    expect(c.orientation).toBe("vertical");
    expect(c.leftOut).toBe(0);
  });

  it("goes vertical when a horizontal text would lie on the curve", () => {
    const ink = new InkIndex([80, 85, 90], [110, 110, 110]); // the curve runs through the first label's text
    const c = chooseOrientation([at(50)], [0], { ink, frame });
    expect(c.orientation).toBe("vertical");
  });

  it("leaves out, and counts, a label whose box leaves the frame or meets the legend", () => {
    const top: LabelBoxes = { horizontal: { x0: 10, y0: -5, x1: 60, y1: 15 }, vertical: { x0: 10, y0: -40, x1: 30, y1: 18 } };
    const legend: Rect = { x0: 180, y0: 30, x1: 260, y1: 130 };
    const c = chooseOrientation([top, at(200), at(300)], [0, 1, 2], { ink: noInk, frame, legend });
    expect(c.keep).toEqual([false, false, true]);
    expect(c.leftOut).toBe(2);
  });
});

describe("curveAt", () => {
  it("reads the drawn curve at the peak's own X, on a descending axis too", () => {
    expect(curveAt([0, 10, 20], [0, 100, 0], 5)).toBe(50);
    expect(curveAt([20, 10, 0], [0, 100, 0], 15)).toBe(50);
    expect(curveAt([0, 10], [1, 2], 30)).toBeNull();
  });
});
