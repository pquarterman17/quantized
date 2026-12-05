import { describe, expect, it } from "vitest";

import { LEGEND_PX, spatialLegendPx } from "./spatialLegendSize";

describe("spatialLegendPx", () => {
  it("is the plot's own size on a wide, tall panel", () => {
    expect(spatialLegendPx({ fontSize: 16, width: 900, height: 600, rows: 3 })).toBe(LEGEND_PX);
  });
  it("shrinks with the panel's tick text on a narrow panel", () => {
    expect(spatialLegendPx({ fontSize: 16, width: 200, height: 600, rows: 3 })).toBeLessThan(LEGEND_PX);
  });
  it("follows the band scale and never takes more than its share of the height", () => {
    const full = spatialLegendPx({ fontSize: 16, width: 900, height: 600, rows: 2 });
    expect(spatialLegendPx({ fontSize: 16, width: 900, height: 600, rows: 2, bandScale: 0.7 })).toBeLessThan(full);
    const px = spatialLegendPx({ fontSize: 16, width: 900, height: 150, rows: 3 });
    expect(px * (3 * 1.45 + 0.9)).toBeLessThanOrEqual(0.5 * 150 + 1e-9);
  });
  it("keeps a floor", () => expect(spatialLegendPx({ fontSize: 16, width: 50, height: 40, rows: 6 })).toBe(7));
});
