// A Pareto page's text sizes (points of Origin's page) as the Stage's own size fields (F-995). The page is the
// `pareto_text` specimen's (6432 x 4560 at 600 per inch: 10.72 in = 771.84 pt wide), whose default sizes are
// Origin's own 14 / 16 / 20 pt, so a default page is the Stage's default and only a size that differs is written.
import { describe, expect, it } from "vitest";

import { paretoTextPatch, STAT_DEFAULT_PX, STAT_TEXT_MAX_PX, STAT_TEXT_MIN_PX } from "./originStatText";

const page = { width: 6432, height: 4560, resx: 600, resy: 600 };
const view = { yFmt: { mode: "auto" }, axisLabelStyles: {}, titleFont: undefined } as never;
const px = (pt: number) => Math.round((pt / 771.84) * 900);

describe("paretoTextPatch", () => {
  it("leaves the tick and axis-title sizes of Origin's own defaults to the Stage's", () => {
    expect(px(14)).toBe(STAT_DEFAULT_PX.tick);
    expect(px(16)).toBe(STAT_DEFAULT_PX.title);
    expect(paretoTextPatch({ page, pareto_text_pt: { tick: 14, axis_title: 16 } }, view)).toBeNull();
  });

  it("writes a tick size in points (the popup's unit), the axis title in px and the plot title font in px", () => {
    const patch = paretoTextPatch({ page, pareto_text_pt: { tick: 22, axis_title: 24, plot_title: 30 } }, view);
    expect(patch?.yFmt?.size).toBeCloseTo(STAT_TEXT_MAX_PX.tick * 0.75, 6); // 22 pt = 26 px, held at the ceiling
    expect(Math.round(((patch?.yFmt?.size ?? 0) * 96) / 72)).toBe(22); // `statAxisView` reads it back as px
    expect(patch?.axisLabelStyles?.y?.size).toBe(28);
    expect(patch?.titleFont?.size).toBe(35);
  });

  it("is proportional to the page's width: the same points on a page twice as wide are half the size", () => {
    const wide = { ...page, width: page.width * 2 };
    expect(paretoTextPatch({ page: wide, pareto_text_pt: { tick: 36 } }, view)?.yFmt?.size).toBeCloseTo(px(36 / 2) * 0.75, 6);
    expect(paretoTextPatch({ page, pareto_text_pt: { tick: 18 } }, view)?.yFmt?.size).toBeCloseTo(px(18) * 0.75, 6); // 21 px, under the ceiling
  });

  it("keeps what the view already holds and touches only the sizes that differ", () => {
    const own = { yFmt: { mode: "fixed", digits: 3 }, axisLabelStyles: { y: { bold: true }, x: { italic: true } }, titleFont: { bold: true } } as never;
    const patch = paretoTextPatch({ page, pareto_text_pt: { tick: 22, axis_title: 24, plot_title: 30 } }, own);
    expect(patch?.yFmt).toMatchObject({ mode: "fixed", digits: 3 });
    expect(patch?.axisLabelStyles).toMatchObject({ y: { bold: true, size: 28 }, x: { italic: true } });
    expect(patch?.titleFont).toMatchObject({ bold: true, size: 35 });
    expect(paretoTextPatch({ page, pareto_text_pt: { tick: 22 } }, own)).not.toHaveProperty("titleFont");
  });

  it("draws a tiny size at the smallest readable and a huge one at the largest that fits", () => {
    const tiny = paretoTextPatch({ page, pareto_text_pt: { tick: 4, axis_title: 4, plot_title: 4 } }, view);
    expect([tiny?.yFmt?.size, tiny?.axisLabelStyles?.y?.size, tiny?.titleFont?.size]).toEqual([STAT_TEXT_MIN_PX * 0.75, STAT_TEXT_MIN_PX, STAT_TEXT_MIN_PX]);
    const huge = paretoTextPatch({ page, pareto_text_pt: { tick: 72, axis_title: 72, plot_title: 72 } }, view);
    expect([huge?.yFmt?.size, huge?.axisLabelStyles?.y?.size, huge?.titleFont?.size]).toEqual([STAT_TEXT_MAX_PX.tick * 0.75, STAT_TEXT_MAX_PX.title, STAT_TEXT_MAX_PX.plotTitle]);
  });

  it("reads nothing without a size, a page width or a resolution", () => {
    expect(paretoTextPatch({ page, pareto_text_pt: {} }, view)).toBeNull();
    expect(paretoTextPatch({ page, pareto_text_pt: undefined }, view)).toBeNull();
    expect(paretoTextPatch({ page: null, pareto_text_pt: { tick: 30 } }, view)).toBeNull();
    expect(paretoTextPatch({ page: { width: 6432, height: 4560 }, pareto_text_pt: { tick: 30 } }, view)).toBeNull();
    expect(paretoTextPatch({ page, pareto_text_pt: { tick: 0, axis_title: -3 } }, view)).toBeNull();
  });

  it("does not draw the right axis' own sizes separately (the Stage has one size per plot)", () => {
    expect(paretoTextPatch({ page, pareto_text_pt: { tick_y2: 30, tick_x: 30, right_title: 30 } }, view)).toBeNull();
  });
});
