import { describe, expect, it } from "vitest";

import type { PlotPayload } from "./plotdata";
import { everyPanelHidesEverything, type PanelRange } from "./panelRangeHidden";

const payload = (xs: number[], ys: number[]): PlotPayload => ({
  data: [xs, ys], series: [{ label: "y", kind: "line" }], xLabel: "x", xUnit: "",
} as unknown as PlotPayload);
const panel = (xs: number[], ys: number[], ranges: PanelRange["ranges"]): PanelRange => ({ payload: payload(xs, ys), ranges, ctx: {} });

describe("everyPanelHidesEverything", () => {
  const far = { xLim: [1e6, 2e6] as [number, number] };
  it("is true only when every panel's curves are out of its fixed range", () => {
    expect(everyPanelHidesEverything([panel([1, 2, 3], [1, 2, 3], far), panel([1, 2, 3], [3, 2, 1], far)])).toBe(true);
  });
  it("is false when ONE panel still has a point in view", () => {
    expect(everyPanelHidesEverything([panel([1, 2, 3], [1, 2, 3], far), panel([1e6 + 1, 1e6 + 2], [1, 2], far)])).toBe(false);
  });
  it("is false (silent) when unsure: no panels, an unreadable panel, an autoscaled view, more ink", () => {
    expect(everyPanelHidesEverything([])).toBe(false);
    expect(everyPanelHidesEverything([panel([1, 2], [1, 2], far), { payload: null, ranges: far, ctx: {} }])).toBe(false);
    expect(everyPanelHidesEverything([panel([1, 2], [1, 2], {})])).toBe(false);
    expect(everyPanelHidesEverything([{ ...panel([1, 2], [1, 2], far), ctx: { moreInk: true } }])).toBe(false);
  });
  it("judges each panel under its OWN range (a page grid)", () => {
    const a = panel([1, 2, 3], [1, 2, 3], { xLim: [0, 10], yLim: [100, 200] }); // out of its own y range
    const b = panel([1, 2, 3], [1, 2, 3], { xLim: [0, 10], yLim: [0, 10] }); // in view
    expect(everyPanelHidesEverything([a, a])).toBe(true);
    expect(everyPanelHidesEverything([a, b])).toBe(false);
  });
});
