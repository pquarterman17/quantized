// The right band of a box / violin plot with a right-hand value axis is the "y2" axis for a double-click (F-986).
import { describe, expect, it } from "vitest";

import { axisAtPoint } from "./statAxisHit";

const rect = { x: 50, y: 20, w: 300, h: 200 };

describe("axisAtPoint, the right band", () => {
  it("is y2 right of the plot, between its top and bottom, only when the plot has a right axis", () => {
    expect(axisAtPoint(rect, 460, 300, 380, 100, true)).toBe("y2");
    expect(axisAtPoint(rect, 460, 300, 380, 100)).toBeNull();
    expect(axisAtPoint(rect, 460, 300, 380, 250, true)).toBeNull(); // below the plot's frame: the corner
  });
  it("leaves the left and bottom bands and the plot itself as they were", () => {
    expect(axisAtPoint(rect, 460, 300, 20, 100, true)).toBe("y");
    expect(axisAtPoint(rect, 460, 300, 100, 250, true)).toBe("x");
    expect(axisAtPoint(rect, 460, 300, 100, 100, true)).toBeNull();
  });
});
