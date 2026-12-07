// The legend swatch of a bar or an area with a look (lib/barSwatch.ts): a box only where something is filled, the area's box edged with
// its own line, and the same pattern gap as the canvas and the export.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { barSwatch } from "./barSwatch";
import { LEGEND_SWATCH_INSET } from "./legendSwatchInset";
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

  it("stands as long as the line swatch of the same legend: both start 1 unit in, whatever the swatch length", () => {
    for (const lenEm of [undefined, 1.6, 3]) {
      const wide = lenEm ? Math.round(lenEm * 15) : 24;
      const box = renderToStaticMarkup(barSwatch({ bars: true, fillColor: "#ffd27f" }, "#336699", lenEm)!);
      const x = Number(/<rect x="([\d.]+)"/.exec(box)![1]);
      const width = Number(/width="([\d.]+)"/.exec(box)![1]);
      expect(x).toBe(LEGEND_SWATCH_INSET);
      expect(x + width).toBe(wide - LEGEND_SWATCH_INSET);
    }
  });
});
