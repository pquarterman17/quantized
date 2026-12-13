// A click, and so a double-click, on a STEPPED curve or inside a BAR hits that series (#1443): the hit test used to measure the straight
// lines between the data points, so a tread or riser of a step and the body of a bar missed, selected nothing and (on a double-click)
// reset the view instead of opening the object's popup. A click on empty plot area still hits nothing.

import { afterEach, describe, expect, it } from "vitest";

import { recordBars } from "../../lib/uplotBars";
import { stepOutline } from "../../lib/uplotStepShape";
import { makeFakePlot, OVER } from "../../test/plotSelectionFixture";
import { nearestCurve, pickAt, visibleRuns } from "./plotPick";

afterEach(() => {
  document.body.innerHTML = "";
});
const at = (x: number, y: number): [number, number] => [OVER.left + x * 10, OVER.top + (10 - y) * 10];
const local = (x: number, y: number): [number, number] => [x * 10, (10 - y) * 10];

describe("a stepped curve", () => {
  const data = [[0, 5, 10], [2, 8, 2], [NaN, NaN, NaN]];
  const stepped = (mode?: "post" | "pre" | "mid") => {
    const f = makeFakePlot({ data });
    if (mode) (f.u.series[1] as { qzStep?: string }).qzStep = mode;
    return f;
  };
  it("is hit on its tread and its riser, which the straight line through the points misses", () => {
    const { u, over } = stepped("post");
    expect(pickAt(u, over, ...at(2.5, 2), [0, 1], false)).toEqual({ kind: "series", channel: 0 }); // the tread at y = 2
    expect(pickAt(u, over, ...at(5, 5), [0, 1], false)).toEqual({ kind: "series", channel: 0 }); // the riser at x = 5
    expect(pickAt(u, over, ...at(7.5, 8), [0, 1], false)).toEqual({ kind: "series", channel: 0 });
  });
  it("was missed without the step shape (the bug)", () => {
    const { u, over } = stepped();
    expect(pickAt(u, over, ...at(2.5, 2), [0, 1], false)).toBeNull();
  });
  it("follows its alignment: post holds to the next X, pre jumps at its own, mid half way", () => {
    const run: [number, number][] = [[0, 20], [50, 80]];
    expect(stepOutline(run, "post", 0)).toEqual([[0, 20], [50, 20], [50, 80]]);
    expect(stepOutline(run, "pre", 0)).toEqual([[0, 20], [0, 80], [50, 80]]);
    expect(stepOutline(run, "mid", 0)).toEqual([[0, 20], [25, 20], [25, 80], [50, 80]]);
    expect(stepOutline([[20, 0], [80, 50]], "post", 1)).toEqual([[20, 0], [20, 50], [80, 50]]); // a turned plot runs along the second coordinate
  });
  it("still leaves empty plot area empty", () => {
    const { u, over } = stepped("post");
    expect(pickAt(u, over, ...at(2.5, 6), [0, 1], false)).toBeNull();
    expect(visibleRuns(u, 0)[0].length).toBe(5); // 3 points, a corner for each of the two jumps
  });
});

describe("a bar", () => {
  it("is hit anywhere inside it, not only along its top", () => {
    const { u, over } = makeFakePlot({ data: [[0, 5, 10], [4, 6, 4], [NaN, NaN, NaN]] });
    // the bar of series 1 over x 4..6 (CSS px 40..60), from y = 0 up to 6
    const [x0, y0] = local(4, 6);
    recordBars(u, 1, [[x0, y0, 20, 60]]);
    expect(pickAt(u, over, ...at(5, 2), [0, 1], false)).toEqual({ kind: "series", channel: 0 }); // inside, 4 units under its top
    expect(pickAt(u, over, ...at(8, 2), [0, 1], false)).toBeNull(); // beside it
    expect(nearestCurve(u, local(5, 1), 2, 12)).toBe(0);
  });
  it("lets a curve right under the pointer win over the bar behind it", () => {
    const { u } = makeFakePlot({ data: [[0, 5, 10], [4, 6, 4], [1, 1.1, 1]] });
    const [x0, y0] = local(4, 6);
    recordBars(u, 1, [[x0, y0, 20, 60]]);
    expect(nearestCurve(u, local(5, 1.05), 2, 12)).toBe(1); // series 2's line at y = 1
  });
});
