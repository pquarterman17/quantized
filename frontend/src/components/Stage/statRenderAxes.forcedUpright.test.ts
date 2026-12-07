// A category axis whose labels the canvas cap forces upright (no room under the plot to turn them: a panel of a small page)
// cuts each label to its own slot, and thins them when even four letters do not fit a slot, instead of letting
// neighbours print over each other (soil deep `Graph20` in a 381 px window).

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { monospaceEstimate, setLabelMeasurer } from "./statLabelMetrics";
import { categoryAxisLayout } from "./statRenderAxes";

const GLYPH = 6;
const NAMES = ["Annual cropland / field-crop system", "Bare or sparse vegetation", "Grassland", "Perennial crops"];

beforeAll(() => setLabelMeasurer((t) => t.length * GLYPH));
afterAll(() => setLabelMeasurer(monospaceEstimate));

describe("labels the cap forces upright", () => {
  const style = { fit: "auto" as const };

  it("are cut to the slot, one in every slot, when the slot holds four letters", () => {
    const wide = categoryAxisLayout(NAMES, style, 60, 30);
    expect(wide.rotation).toBe(0);
    expect(wide.step).toBe(1);
    for (const lines of wide.lines) expect(lines[0].length * GLYPH).toBeLessThanOrEqual(30);
    expect(wide.lines[0][0].endsWith("…")).toBe(true);
  });

  it("are thinned (every second one) and cut to two slots when a slot is narrower than four letters", () => {
    const narrow = categoryAxisLayout(NAMES, style, 60, 14);
    expect(narrow.rotation).toBe(0);
    expect(narrow.step).toBeGreaterThan(1);
    for (const lines of narrow.lines) expect(lines[0].length * GLYPH).toBeLessThanOrEqual(14 * narrow.step);
  });

  it("are left alone when the user asked for upright labels (no cap pressure)", () => {
    const upright = categoryAxisLayout(NAMES, { rotation: 0, wrap: false }, undefined, 14);
    expect(upright.step).toBe(1);
    expect(upright.lines[0][0]).toBe(NAMES[0]);
  });
});
