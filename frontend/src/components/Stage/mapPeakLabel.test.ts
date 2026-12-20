import { describe, expect, it } from "vitest";

import { peakLabelPlace } from "./mapPeakLabel";

const rect = { x: 50, y: 20, w: 300, h: 200 };

describe("peakLabelPlace", () => {
  it("puts the name right of and above the marker when there is room", () => {
    expect(peakLabelPlace(100, 100, 40, 12, rect)).toEqual({ align: "left", baseline: "bottom", x: 108, y: 98 });
  });

  it("moves it to the left of a marker near the right edge, where it ran into the colour bar", () => {
    const p = peakLabelPlace(340, 100, 55, 12, rect);
    expect(p).toMatchObject({ align: "right", x: 332 });
  });

  it("puts it below a marker at the top edge", () => {
    expect(peakLabelPlace(100, 24, 40, 12, rect)).toMatchObject({ baseline: "top", y: 26 });
  });
});
