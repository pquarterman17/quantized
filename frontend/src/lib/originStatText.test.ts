// A Pareto page's text sizes (points of Origin's page) as the Stage's own size fields (F-995, F-1210). Owner decision 2026-12-15: an
// imported text is FIXED, the Stage's tick size times its ratio to Origin's tick size (clamped 0.6 to 2.5), whatever the page's size.
import { describe, expect, it } from "vitest";

import { originLegendState } from "./originLegendState";
import { paretoTextPatch, plotTitlePx, STAT_DEFAULT_PX, STAT_TEXT_MAX_PX } from "./originStatText";

const view = { axisLabelStyles: {}, titleFont: undefined } as never;
const fixed = (pt: number, tick: number) => Math.round(STAT_DEFAULT_PX.tick * Math.min(2.5, Math.max(0.6, pt / tick)));

describe("paretoTextPatch", () => {
  it("never writes a tick size: the tick numbers are the Stage's own, the ratio's anchor", () => {
    expect(paretoTextPatch({ pareto_text_pt: { tick: 22 } }, view)).toBeNull();
    expect(paretoTextPatch({ pareto_text_pt: { tick: 14 } }, view)).toBeNull();
  });

  it("writes the axis title in px and the plot title font in px at their ratio to Origin's ticks", () => {
    const patch = paretoTextPatch({ pareto_text_pt: { tick: 22, axis_title: 30, plot_title: 40 } }, view);
    expect(patch?.axisLabelStyles?.y?.size).toBe(fixed(30, 22)); // 22 px
    expect(patch?.titleFont?.size).toBe(fixed(40, 22)); // 29 px
  });

  it("does not depend on the page's size: the same points beside the same ticks are the same px", () => {
    // the page's width is not an input any more (it was a share of the page's width)
    expect(paretoTextPatch({ pareto_text_pt: { tick: 36, axis_title: 54 } }, view)?.axisLabelStyles?.y?.size).toBe(24);
    expect(paretoTextPatch({ pareto_text_pt: { tick: 18, axis_title: 27 } }, view)?.axisLabelStyles?.y?.size).toBe(24);
  });

  it("keeps what the view already holds and touches only the sizes that differ", () => {
    const own = { axisLabelStyles: { y: { bold: true }, x: { italic: true } }, titleFont: { bold: true } } as never;
    const patch = paretoTextPatch({ pareto_text_pt: { tick: 22, axis_title: 30, plot_title: 40 } }, own);
    expect(patch?.axisLabelStyles).toMatchObject({ y: { bold: true, size: 22 }, x: { italic: true } });
    expect(patch?.titleFont).toMatchObject({ bold: true, size: 29 });
    expect(paretoTextPatch({ pareto_text_pt: { tick: 22, axis_title: 30 } }, own)).not.toHaveProperty("titleFont");
  });

  it("clamps the ratio (0.6 to 2.5) so a bad file cannot make tiny or huge text, then the Stage's range", () => {
    const tiny = paretoTextPatch({ pareto_text_pt: { tick: 40, axis_title: 4, plot_title: 4 } }, view);
    expect([tiny?.axisLabelStyles?.y?.size, tiny?.titleFont?.size]).toEqual([10, 10]); // 0.6 x 16 px
    const huge = paretoTextPatch({ pareto_text_pt: { tick: 4, axis_title: 72, plot_title: 72 } }, view);
    expect([huge?.axisLabelStyles?.y?.size, huge?.titleFont?.size]).toEqual([Math.min(STAT_TEXT_MAX_PX.title, 40), Math.min(STAT_TEXT_MAX_PX.plotTitle, 40)]);
  });

  it("reads nothing without a size or without Origin's tick size to compare with", () => {
    expect(paretoTextPatch({ pareto_text_pt: {} }, view)).toBeNull();
    expect(paretoTextPatch({ pareto_text_pt: undefined }, view)).toBeNull();
    expect(paretoTextPatch({ pareto_text_pt: { axis_title: 30 } }, view)).toBeNull();
    expect(paretoTextPatch({ pareto_text_pt: { tick: 0, axis_title: -3 } }, view)).toBeNull();
  });

  it("does not draw the right axis' own sizes separately (the Stage has one size per plot)", () => {
    expect(paretoTextPatch({ pareto_text_pt: { tick_y2: 30, tick_x: 30, right_title: 30 } }, view)).toBeNull();
  });
});

describe("the size of an imported graph title (F-1614)", () => {
  const fig = (text_pt: object | undefined, plot_title = "Title") => ({ plot_title, text_pt, legend_position: null, x_from: 0, x_to: 1, y_from: 0, y_to: 1, x_log: false, y_log: false }) as never;
  it("is its ratio to Origin's own tick numbers, within the Stage's range", () => {
    expect(plotTitlePx(fig({ tick: 18, plot_title: 25 }))).toBe(fixed(25, 18));
    expect(plotTitlePx(fig({ tick: 10, plot_title: 90 }))).toBe(STAT_TEXT_MAX_PX.plotTitle);
  });
  it("reaches the plot's title font, and a file without a size leaves the default", () => {
    expect(originLegendState(fig({ tick: 18, plot_title: 25 })).titleFont).toEqual({ size: fixed(25, 18) });
    for (const f of [fig(undefined), fig({ tick: 18 }), fig({ plot_title: 25 }), fig({ tick: 18, plot_title: 25 }, "")]) expect(originLegendState(f)).not.toHaveProperty("titleFont");
  });
});
