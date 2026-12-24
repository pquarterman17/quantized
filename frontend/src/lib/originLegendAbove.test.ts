import { describe, expect, it } from "vitest";

import { originLegendState } from "./originLegendState";
import { legendXYOrNull } from "./plotviewDecor";
import { frameAnchorStyle } from "./uplotFrameVars";

const FIG = { x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, legend_pos: { x: 0.6, y: 1.1 } } as const;

describe("a legend Origin draws above the frame", () => {
  it("is applied as [align, -columns], not snapped into a corner of the frame", () => {
    expect(originLegendState({ ...FIG, legend_above: 0.5, legend_columns: 4 }).legendFrameXY).toEqual([0.5, -4]);
    expect(originLegendState({ ...FIG, legend_above: 0.9106 }).legendFrameXY).toEqual([1, -1]);
    expect(originLegendState({ ...FIG }).legendFrameXY).toBeNull();
  });

  it("keeps the columns of a legend inside the frame", () => {
    expect(originLegendState({ ...FIG, legend_columns: 3 }).legendLook?.columns).toBe(3);
    expect(originLegendState({ ...FIG, legend_above: 0, legend_columns: 3 }).legendLook).toBeUndefined();
  });

  it("stands over the frame on screen", () => {
    const s = frameAnchorStyle([1, -4]);
    expect(s["--lg-n"]).toBe(4);
    expect(s["--lg-a"]).toBe(1);
    expect(s.top).toBe(frameAnchorStyle([1, 0]).top);
    expect(frameAnchorStyle([0.2, 0.1])["--lg-n"]).toBeUndefined();
  });

  it("survives a saved project, where any other negative place is clamped", () => {
    expect(legendXYOrNull([1, -4], true)).toEqual([1, -4]);
    expect(legendXYOrNull([1, -0.2], true)).toEqual([1, 0]);
    expect(legendXYOrNull([1, -4])).toEqual([1, 0]);
  });
});
