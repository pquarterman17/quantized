// A refused facet request (split, or greyed) goes out with plain markers: the text fields are stripped, through the
// same predicate (`facetTextRefusal`) the screen calls. An unrefused one is returned untouched when nothing asks.

import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { withSpecTexts } from "./markerTextSpec";
import { defaultPlotView } from "./plotview";

const style = { color: "#123456", marker: true, marker_text: "A", marker_text_size: 12, marker_text_from: "letters", marker_texts: ["A"] };
const spec = {
  dataset: { time: [0], values: [[1, 0]], labels: ["y", "g"], units: ["", ""], metadata: {} },
  facets: [{ label: "0", x: [0], series: [{ label: "y", y: [1], style }] }],
} as unknown as FigureSpec;
const run = (split: boolean, grey: boolean) => withSpecTexts(spec, { ...defaultPlotView(), facetKey: 1, yKeys: [0] }, spec.dataset as never, null, null, false, split, grey);
const styleOf = (s: FigureSpec) => s.facets![0].series[0].style as Record<string, unknown>;

describe("withSpecTexts on a facet request", () => {
  it.each([[true, false], [false, true], [true, true]])("split=%s grey=%s sends the plain marker", (split, grey) => {
    const out = styleOf(run(split, grey));
    expect(out).toEqual({ color: "#123456", marker: true });
  });
  it("is untouched when the grid is not refused and nothing asks", () => {
    expect(run(false, false)).toBe(spec);
  });
  it("keeps a literal-only symbol when the grid is refused", () => {
    const lit = { color: "#123456", marker: true, marker_text: "Q", marker_text_size: 12 };
    const only = { ...spec, facets: [{ label: "0", x: [0], series: [{ label: "y", y: [1], style: lit }] }] } as unknown as FigureSpec;
    const out = withSpecTexts(only, { ...defaultPlotView(), facetKey: 1, yKeys: [0] }, only.dataset as never, null, null, false, true, true);
    expect(out.facets![0].series[0].style).toEqual(lit);
  });
});
