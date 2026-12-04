// The total label on a 100 % stack (wave 52, "the total of a stack": one option): the label sits at the share's top edge and says the TRUE
// running total; a log axis, where the stack is drawn plain, keeps the label at the raw total.

import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import type { SeriesStyle } from "./seriesStyleTypes";
import { stackTotalPlugins } from "./uplotStackTotals";

function draw(styles: SeriesStyle[], log = false): { text: string; y: number }[] {
  const out: { text: string; y: number }[] = [];
  const ctx = new Proxy({ fillText: (t: string, _x: number, y: number) => out.push({ text: t, y }) } as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : () => undefined),
    set: () => true,
  });
  const u = {
    ctx, bbox: { left: 0, top: 0, width: 100, height: 100 },
    data: [[1, 2], [2, 1], [2, 3], [4, 0]],
    series: [{}, { scale: "y" }, { scale: "y" }, { scale: "y" }],
    scales: { y: { distr: log ? 3 : 1 } },
    valToPos: (v: number) => v,
  } as unknown as uPlot;
  (stackTotalPlugins(styles)[0].hooks.draw as (u: uPlot) => void)(u);
  return out;
}

describe("total labels on a 100 % stack", () => {
  const base: SeriesStyle[] = [{ bars: true, stack: true, stackPercent: true }, { bars: true, stack: true }, { bars: true, stack: true, stackTotal: true }];

  it("sit at the top of the stack (100) and keep the true total, though the flag is on another curve", () => {
    const got = draw(base);
    expect(got.map((g) => g.text)).toEqual(["8", "4"]);
    expect(got.map((g) => Math.round(g.y))).toEqual([100 - 4 /* the 3 pt gap, in px at ratio 1 */, 100 - 4]);
  });

  it("a log axis draws the stack plain: the label stays at the raw total", () => {
    expect(draw(base, true).map((g) => g.y)).toEqual([8 - 4, 4 - 4]);
  });

  it("without the flag the label sits at the raw total as before", () => {
    expect(draw(base.map((s) => ({ ...s, stackPercent: undefined }))).map((g) => g.y)).toEqual([8 - 4, 4 - 4]);
  });
});
