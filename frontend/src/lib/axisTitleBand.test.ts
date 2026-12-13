import { describe, expect, it } from "vitest";
import { bandTotals, fitTitlesToBands, MIN_TITLE_PX } from "./axisTitleBand";

// the rectangle a planned bottom title takes under the plot: from the tick band's end to the last line's bottom
const LINE_EM = 1.25;
const block = (a: { size: number; labelGap?: number; labelFont: string; _qzLines?: string[] }) => {
  const px = Number(/([\d.]+)px/.exec(a.labelFont)?.[1]);
  return { top: a.size + (a.labelGap ?? 0), bottom: a.size + (a.labelGap ?? 0) + (1 + (a._qzLines?.length ?? 0)) * px * LINE_EM };
};
const axis = (labelSize: number) => ({ size: 24, labelSize, labelGap: 2, labelFont: "bold 11px sans-serif", label: "State of Power from", _qzFull: "State of Power from 1C HPPC test (W)", _qzLines: ["1C HPPC", "test (W)"], _qzRoom: 150 });

describe("fitTitlesToBands (#1416: a wrapped X title must stay inside the band the page plan gave it)", () => {
  it("leaves a title its band holds", () => {
    const o = { axes: [axis(60)] };
    fitTitlesToBands(o, bandTotals(o), 1);
    expect(o.axes[0].labelFont).toBe("bold 11px sans-serif");
    expect(o.axes[0]._qzLines).toHaveLength(2);
  });
  it("shrinks the same lines until they stand inside the band (measured from the boxes)", () => {
    const o = { axes: [axis(60)] };
    const totals = bandTotals(o); // 84 px at scale 1
    const r = 0.6; // the plan shrank the band to 50 px: 26 px of title band under 24 px of ticks
    o.axes[0].size = 24;
    fitTitlesToBands(o, totals, r);
    const b = block(o.axes[0]);
    expect(b.bottom).toBeLessThanOrEqual(totals[0] * r + 0.01);
    expect(o.axes[0]._qzLines).toHaveLength(2);
    expect(Number(/([\d.]+)px/.exec(o.axes[0].labelFont)![1])).toBeGreaterThanOrEqual(MIN_TITLE_PX);
  });
  it("past the smallest size it is ONE ellipsized line inside the band", () => {
    const o = { axes: [axis(60)] };
    o.axes[0]._qzRoom = 60;
    fitTitlesToBands(o, bandTotals(o), 0.5); // 42 px: 16 px of title band, 3 lines would need 18 px at the smallest size
    expect(o.axes[0]._qzLines).toBeUndefined();
    expect(o.axes[0].label).toMatch(/…$/);
    expect(o.axes[0].label.length).toBeLessThan(o.axes[0]._qzFull.length);
  });
});
