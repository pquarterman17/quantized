// A layer whose Origin file holds two legend boxes that name different plots is two legends (F-750): the first box is the plot's legend and
// leaves out the other's rows, the later box is a legend after the first at its own place. Anything that does not resolve keeps ONE legend.
import { describe, expect, it } from "vitest";

import { originLegendState } from "./originFigureSelection";
import type { OriginFigure } from "./originFigureTypes";

const base = { x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100, y_log: false } as const;
// plots 0 to 2 plot channels 3, 4, 5; box one names 0 and 1, box two names 2
const fig = (over: Partial<OriginFigure> = {}) =>
  ({
    ...base,
    show_legend: true,
    legend_pos: { x: 2, y: 80 },
    legend_boxes: [{ plots: [0, 1], pos: { x: 2, y: 80 } }, { plots: [2], pos: { x: 6, y: 40 } }],
    ...over,
  }) as unknown as OriginFigure;
const channels = { 0: 3, 1: 4, 2: 5 };

describe("separate legend boxes of an Origin page", () => {
  it("the first box leaves out the second's rows; the second is a legend after the first at its frame fraction", () => {
    const s = originLegendState(fig(), channels);
    expect(s.legendLook).toEqual({ hide: [5] });
    expect(s.moreLegends?.[0]?.rows).toEqual([5]);
    expect(s.moreLegends?.[0]?.at[0]).toBeCloseTo(0.6); // x 6 of 10 across
    expect(s.moreLegends?.[0]?.at[1]).toBeCloseTo(0.6); // y 40 of 100 up = 60 % down from the top
    expect(s.legendFrameXY?.[0]).toBeCloseTo(0.2); // the first box's own place, as before
    expect(s.legendFrameXY?.[1]).toBeCloseTo(0.2);
  });

  it("one box, or no channel map, is the one legend as before, and a re-apply clears a previous figure's boxes", () => {
    for (const s of [originLegendState(fig({ legend_boxes: undefined }), channels), originLegendState(fig(), undefined)]) {
      expect(s.legendLook).toBeUndefined();
      expect(s.moreLegends).toBeUndefined();
      expect("moreLegends" in s && "legendLook" in s).toBe(true); // present, so a stale list is overwritten
    }
  });

  it("a box with a plot that has no channel, or a place outside the frame, keeps the merged legend", () => {
    expect(originLegendState(fig(), { 0: 3, 1: 4 }).moreLegends).toBeUndefined();
    expect(originLegendState(fig({ legend_boxes: [{ plots: [0, 1], pos: { x: 2, y: 80 } }, { plots: [2], pos: { x: 60, y: 40 } }] }), channels).moreLegends).toBeUndefined();
  });

  it("a row the first box shares with another stays in the first", () => {
    const s = originLegendState(fig({ legend_boxes: [{ plots: [0, 2], pos: { x: 2, y: 80 } }, { plots: [2, 1], pos: { x: 6, y: 40 } }] }), channels);
    expect(s.legendLook).toEqual({ hide: [4] });
    expect(s.moreLegends?.[0]?.rows).toEqual([5, 4]);
  });
});
