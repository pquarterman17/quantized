import { describe, expect, it } from "vitest";
import { legendRowOrder } from "./legendLookRead";
import { originLegendOrder } from "./originLegendOrder";
import { originLegendState } from "./originLegendState";

const FIG = { x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false } as const;

describe("an imported legend lists its rows in the order of its text (F-872)", () => {
  it("maps the text's plots to the channels they draw", () => {
    expect(originLegendOrder({ legend_order: [2, 1, 0] }, { 0: 4, 1: 5, 2: 6 })).toEqual([6, 5, 4]);
  });

  it("leaves the plot order when a plot has no channel, or nothing was stated", () => {
    expect(originLegendOrder({ legend_order: [2, 1, 0] }, { 0: 4, 2: 6 })).toBeUndefined();
    expect(originLegendOrder({}, { 0: 4 })).toBeUndefined();
    expect(originLegendOrder({ legend_order: [1, 0] }, undefined)).toBeUndefined();
  });

  it("is the legend look's order, which the screen and the export both read", () => {
    const st = originLegendState({ ...FIG, legend_order: [2, 1, 0] }, { 0: 0, 1: 1, 2: 2 });
    expect(st.legendLook?.order).toEqual([2, 1, 0]);
    expect(legendRowOrder(st.legendLook, [0, 1, 2], [0, 1, 2])).toEqual([2, 1, 0]);
    expect(originLegendState({ ...FIG }, { 0: 0 }).legendLook).toBeUndefined();
  });
});
