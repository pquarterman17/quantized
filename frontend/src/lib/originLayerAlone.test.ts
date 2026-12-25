// The rule that says a plot is one layer of an Origin page of several (F-1650): pure geometry over decoded frames.

import { describe, expect, it } from "vitest";

import { withOriginPage } from "./originPageInfo";
import { drawnFrames, ON_PLOT_SHARE, partOfPage, withLayerAlone } from "./originLayerAlone";
import type { SeriesStyle } from "./types";

const PAGE = { width: 4000, height: 3000, resx: 600, resy: 600 };
const TOP_RIGHT = { left: 2900, top: 150, right: 3900, bottom: 850 };
const TOP_LEFT = { left: 200, top: 150, right: 1200, bottom: 850 };
const layer = (frame: typeof TOP_RIGHT | null, over: Record<string, unknown> = {}) => ({ frame, page: PAGE, ...over });
const styles = (frame: typeof TOP_RIGHT | null): Record<number, SeriesStyle> => ({
  0: withOriginPage({ width: 0.5, originPt: { width: 0.5 } }, { page: PAGE, frame, text_pt: { x_title: 6, tick: 6 } }),
  1: { width: 2 }, // a curve with no size of Origin's carries no page
});
const marked = (s: Record<number, SeriesStyle> | null) => Object.values(s ?? {}).map((v) => v.originPt?.page?.part);

describe("partOfPage", () => {
  const drawn = drawnFrames(styles(TOP_RIGHT));

  it("reads the frames the styles state, each once, as fractions of the page", () => {
    expect(drawn).toHaveLength(1);
    expect(drawn[0].left).toBeCloseTo(2900 / 4000, 9);
    expect(drawn[0].bottom).toBeCloseTo(850 / 3000, 9);
    expect(drawnFrames(styles(null))).toEqual([]);
  });

  it("another layer standing elsewhere on the page makes the plot a part of it", () => {
    expect(partOfPage(drawn, [layer(TOP_RIGHT), layer(TOP_LEFT)])).toBe(true);
  });

  it("the page's only layer, or layers on the plot's own frame, are the whole page", () => {
    expect(partOfPage(drawn, [layer(TOP_RIGHT)])).toBe(false);
    // a double-Y partner three page units off (SOP_meas Graph14 layers 5 and 6 are)
    expect(partOfPage(drawn, [layer(TOP_RIGHT), layer({ ...TOP_RIGHT, left: 2897, right: 3897 })])).toBe(false);
    // an inset inside the frame
    expect(partOfPage(drawn, [layer(TOP_RIGHT), layer({ left: 3400, top: 200, right: 3800, bottom: 450 })])).toBe(false);
  });

  it("the threshold is half of the OTHER layer's frame on the plot", () => {
    const shifted = (share: number) => layer({ ...TOP_RIGHT, left: TOP_RIGHT.left - 1000 * (1 - share), right: TOP_RIGHT.right - 1000 * (1 - share) });
    expect(ON_PLOT_SHARE).toBe(0.5);
    expect(partOfPage(drawn, [shifted(0.51)])).toBe(false);
    expect(partOfPage(drawn, [shifted(0.49)])).toBe(true);
  });

  it("what the file does not state proves nothing", () => {
    expect(partOfPage(drawn, [layer(TOP_RIGHT), layer(null)])).toBe(false); // a layer with no decoded frame
    expect(partOfPage(drawn, [layer(TOP_RIGHT), { frame: TOP_LEFT, page: null }])).toBe(false); // no page size
    expect(partOfPage(drawn, [layer(TOP_RIGHT), layer(TOP_LEFT, { off_page: true })])).toBe(false); // not on the page at all
    expect(partOfPage([], [layer(TOP_RIGHT), layer(TOP_LEFT)])).toBe(false); // the plot states no frame
  });
});

describe("withLayerAlone", () => {
  it("marks every page of the plot, and only pages", () => {
    const out = withLayerAlone(styles(TOP_RIGHT), [layer(TOP_RIGHT), layer(TOP_LEFT)]);
    expect(marked(out)).toEqual([true, undefined]);
    expect(out![0].originPt?.page?.frame).toEqual(styles(TOP_RIGHT)[0].originPt?.page?.frame); // the page's own numbers stay
    expect(out![1]).toEqual({ width: 2 });
  });

  it("is nothing for a whole page", () => {
    expect(withLayerAlone(styles(TOP_RIGHT), [layer(TOP_RIGHT)])).toBeNull();
    expect(withLayerAlone(styles(null), [layer(TOP_RIGHT), layer(TOP_LEFT)])).toBeNull();
  });
});
