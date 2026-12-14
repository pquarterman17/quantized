// A panel's y title is cut by the page plan only when it does not fit. The plan used to judge by an average glyph
// width (`GLYPH_EM` = 0.58 em) about 35 % wider than real text (~0.43 em), so "difference (arb. units)" in the middle
// panel of a stack was cut on screen ("difference (arb….") while the export drew it whole. The title is now
// measured with the canvas `axisTitleFit` uses; the estimate stays only where there is no canvas.
import { afterEach, describe, expect, it } from "vitest";

import { setTitleMeasurer } from "./axisTitleFit";
import { framedBandPlan, GLYPH_EM, panelBandInfo, type BandFrame } from "./panelBandScale";
import { sharedYTitles } from "./panelSharedTitle";

const LABEL = "difference (arb. units)";
const REAL_EM = 0.43;
const real = (_font: string, text: string): number => text.length * REAL_EM * 14;
const axes = [{ size: 30, labelSize: 20, label: "x", labelFont: "14px Arimo" }, { size: 40, labelSize: 20, label: LABEL, labelFont: "14px Arimo" }];

// one panel whose y title runs along a 160 px frame with 10 px bands above and below: 174 px of room after the 6 px of air
const plan = (frame: Partial<BandFrame>) => framedBandPlan(
  [{ inset: false, out: { l: 60, t: 10, r: 10, b: 10 }, xTick: 0.5, yTick: 0.5, xTitleLen: 0, yTitleLen: 0, xTitlePx: 14, yTitlePx: 14, xLines: 1, yLines: 1, ...frame }],
  () => [{ left: 60, top: 10, width: 300, height: 160 }],
);

afterEach(() => setTitleMeasurer(undefined));

describe("the page plan measures a y title", () => {
  it("reads the real width from the measurer", () => {
    setTitleMeasurer(real);
    const info = panelBandInfo({ axes });
    expect(info.yEm).toBeCloseTo(REAL_EM, 5);
    expect(info.yTitleLen).toBeCloseTo(LABEL.length * REAL_EM * 14, 5);
  });

  it("keeps a title that fits its panel whole (the estimate cut it)", () => {
    setTitleMeasurer(real);
    expect(plan(panelBandInfo({ axes }))).toBeNull();
    // the old estimate of the same title does not fit 174 px: this is the cut the owner saw
    expect(LABEL.length * GLYPH_EM * 14).toBeGreaterThan(174);
    const old = plan({ yTitleLen: LABEL.length * GLYPH_EM * 14 });
    expect(old?.yChars[0]).toBeLessThan(LABEL.length);
  });

  it("keeps a measured title that fills its frame to within a pixel (no estimate slack)", () => {
    // the XMCD middle panel: a 141.5 px title in a 142 px frame; the 6 px of air cut it to "difference (arb. unit…"
    const p = framedBandPlan(
      [{ inset: false, out: { l: 60, t: 0, r: 10, b: 0 }, xTick: 0.5, yTick: 0.5, xTitleLen: 0, yTitleLen: 141.46, yEm: 0.41, xTitlePx: 15, yTitlePx: 15, xLines: 1, yLines: 1 }],
      () => [{ left: 60, top: 0, width: 300, height: 142 }],
    );
    expect(p).toBeNull();
  });

  it("still cuts a title that really does not fit, by its measured width", () => {
    setTitleMeasurer((_f, t) => t.length * REAL_EM * 14 * 2);
    const p = plan(panelBandInfo({ axes }));
    const chars = p?.yChars[0];
    expect(chars).toBeLessThan(LABEL.length);
    // 174 px at 0.86 em per char of 14 px
    expect(chars).toBe(Math.floor(174 / (REAL_EM * 2 * 14)));
  });

  it("falls back to the estimate where there is no canvas", () => {
    setTitleMeasurer(null);
    const info = panelBandInfo({ axes });
    expect(info.yEm).toBeUndefined();
    expect(info.yTitleLen).toBeCloseTo(LABEL.length * GLYPH_EM * 14, 5);
  });

  it("a shared title is judged by its measured width too", () => {
    const stack = (em?: number) => [
      { rect: { left: 0, top: 0, width: 100, height: 170 }, label: LABEL, px: 14, em },
      { rect: { left: 0, top: 170, width: 100, height: 170 }, label: "", px: 14 },
    ];
    expect(sharedYTitles(stack(REAL_EM))).toEqual([]); // 138 px in 164: it fits its own panel, nothing is borrowed
    expect(sharedYTitles(stack())).toHaveLength(1); // the estimate (187 px) borrowed the panel below
  });
});
