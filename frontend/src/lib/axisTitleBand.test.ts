import { describe, expect, it } from "vitest";
import { bandBases, fitTitlesToBands, MIN_TITLE_PX } from "./axisTitleBand";
import { scaledAxis, scaledOuts, SCREEN_K, TITLE_LINE_EM, type BandFrame } from "./panelBandScale";

// the rectangle a planned bottom title takes under the plot: from the tick band's end to the last line's bottom
const block = (a: { size: number; labelGap?: number; labelFont: string; _qzLines?: string[] }) => {
  const px = Number(/([\d.]+)px/.exec(a.labelFont)?.[1]);
  return { top: a.size + (a.labelGap ?? 0), bottom: a.size + (a.labelGap ?? 0) + (1 + (a._qzLines?.length ?? 0)) * px * TITLE_LINE_EM };
};
const axis = (labelSize: number) => ({ size: 24, labelSize, labelGap: 2, labelFont: "bold 11px sans-serif", label: "State of Power from", _qzFull: "State of Power from 1C HPPC test (W)", _qzLines: ["1C HPPC", "test (W)"], _qzRoom: 150 });
const sFor = (ratio: number) => ratio ** (1 / SCREEN_K);

describe("fitTitlesToBands (#1416: a wrapped X title must stay inside the band the page plan gave it)", () => {
  it("leaves a title its band holds", () => {
    const o = { axes: [axis(60)] };
    fitTitlesToBands(o, bandBases(o), 1);
    expect(o.axes[0].labelFont).toBe("bold 11px sans-serif");
    expect(o.axes[0]._qzLines).toHaveLength(2);
  });
  it("the plan reserves the lines: at the scale it chose the title keeps its size (the band the plan counted, not the first line's)", () => {
    const o = { axes: [axis(60)] };
    const bases = bandBases(o);
    const s = sFor(0.6);
    // the band the plan reserved for this axis, from the page plan's own formula
    const frame: BandFrame = { inset: false, out: { l: 0, t: 0, r: 0, b: bases[0].size + bases[0].label }, xTick: bases[0].size / (bases[0].size + bases[0].label), yTick: 1, xTitleLen: 0, yTitleLen: 0, xTitlePx: 11, yTitlePx: 11, xLines: 3, yLines: 1 };
    const reserved = scaledOuts([frame], s, [0], [0], SCREEN_K)[0].b;
    // the axis as the page applies the plan to it: `scaledAxis` (fonts by s, the tick band by the ratio, the title band by the plan's rule)
    const scaled = scaledAxis({ ...o.axes[0], font: "10px sans-serif", gap: 5, ticks: { size: 10 } }, s, 0, null, SCREEN_K, true);
    const keptFont = scaled.labelFont;
    const sc = { axes: [scaled] };
    fitTitlesToBands(sc, bases, s);
    expect(sc.axes[0].labelFont).toBe(keptFont); // not shrunk: the plan counted the lines
    expect(block(sc.axes[0]).bottom).toBeLessThanOrEqual(reserved + 1.5);
  });
  it("shrinks the same lines when the band is genuinely too small (measured from the boxes)", () => {
    const o = { axes: [axis(60)] };
    const bases = bandBases(o);
    const s = sFor(0.6);
    o.axes[0].labelSize = 24; // a title band the page could not give
    fitTitlesToBands(o, bases, s);
    const b = block(o.axes[0]);
    expect(b.bottom).toBeLessThanOrEqual(o.axes[0].size + 24 + 0.01);
    expect(o.axes[0]._qzLines).toHaveLength(2);
    expect(Number(/([\d.]+)px/.exec(o.axes[0].labelFont)![1])).toBeGreaterThanOrEqual(MIN_TITLE_PX);
  });
  it("past the smallest size it is ONE ellipsized line inside the band", () => {
    const o = { axes: [axis(60)] };
    const bases = bandBases(o);
    o.axes[0]._qzRoom = 60;
    o.axes[0].labelSize = 14; // 3 lines would need 18 px at the smallest size
    fitTitlesToBands(o, bases, sFor(0.5));
    expect(o.axes[0]._qzLines).toBeUndefined();
    expect(o.axes[0].label).toMatch(/…$/);
    expect(o.axes[0].label.length).toBeLessThan(o.axes[0]._qzFull.length);
  });
});
