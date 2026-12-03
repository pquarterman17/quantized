import { describe, expect, it } from "vitest";
import wire from "../../../../tests/fixtures/wire/stat_dot_size.json";
import { FLIER_RADIUS, POINT_RADIUS } from "./statDotSize";

describe("the stage's dot sizes agree with the export's fixture", () => {
  it("draws the radii the export scales from", () => {
    expect(FLIER_RADIUS).toBe(wire.flier_radius_px);
    expect(POINT_RADIUS).toBe(wire.point_radius_px);
  });
  it.each(wire.cases)("the export diameter at $axes_width_pt pt is the screen's fraction, clamped", (c) => {
    const pt = (r: number) => Math.min(wire.max_pt, Math.max(wire.min_pt, ((2 * r) / wire.reference_plot_px) * c.axes_width_pt));
    expect(pt(FLIER_RADIUS)).toBeCloseTo(c.flier_pt, 6);
    expect(pt(POINT_RADIUS)).toBeCloseTo(c.point_pt, 6);
  });
});
