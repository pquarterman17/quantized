// The legend swatch of a bar or an area with a look (lib/barSwatch.ts): a box only where something is filled, the area's box edged with
// its own line, and the same pattern gap as the canvas and the export.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { barSwatch } from "./barSwatch";
import type { SeriesStyle } from "./seriesStyleTypes";

const markup = (style: SeriesStyle): string => {
  const node = barSwatch(style, "#336699");
  return node ? renderToStaticMarkup(node) : "";
};

describe("barSwatch", () => {
  it("draws a box for a bar and for an area with a look", () => {
    expect(markup({ bars: true, fillColor: "#ffd27f" })).toContain("#ffd27f");
    expect(markup({ fill: "under", fillColor: "#ffd27f" })).toContain("#ffd27f");
  });

  it("draws none where nothing is filled: a look that stayed behind on a curve with fill none", () => {
    expect(markup({ fill: "none", fillAlpha: 0.3, fillColor: "#ffd27f" })).toBe("");
    expect(markup({ fillColor: "#ffd27f" })).toBe("");
  });

  it("edges an area with its line, not with the border a bar would have", () => {
    const area = markup({ fill: "under", fillColor: "#ffd27f", edgeColor: "#000000", edgeWidth: 5, width: 1 });
    expect(area).toContain('stroke="#336699"');
    expect(area).toContain('stroke-width="1"');
    expect(area).not.toContain("#000000");
    expect(markup({ bars: true, fillColor: "#ffd27f", edgeColor: "#000000" })).toContain('stroke="#000000"');
  });
});
