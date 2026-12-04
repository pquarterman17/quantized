// A note pinned to the PAGE can stand outside the plot frame, in the margin of the canvas (plan item 56, P67): its place is a fraction
// of the whole canvas, and the drag clamp keeps it on the canvas, not in the frame.
import { describe, expect, it } from "vitest";

import { canvasPxToPageXY, clampPageXY, pageXYToCanvasPx } from "./annotationGeometry";

const [W, H] = [800, 600];
const frame = { left: 70, top: 20, width: 700, height: 500 }; // the plot frame inside the canvas: the margin is the rest

describe("a page-pinned note outside the frame", () => {
  it("keeps a place in the left and bottom margins through the clamp and the round trip", () => {
    const margin = canvasPxToPageXY(20, 570, W, H); // left of the frame, below it
    const px = pageXYToCanvasPx(clampPageXY(margin.x, margin.y, W, H), W, H);
    expect(px.x).toBeLessThan(frame.left);
    expect(px.y).toBeGreaterThan(frame.top + frame.height);
    expect(px).toEqual({ x: 20, y: 570 });
  });
  it("is pulled back onto the canvas, not into the frame, when dragged past its edge", () => {
    const c = clampPageXY(-0.4, 1.6, W, H);
    const px = pageXYToCanvasPx(c, W, H);
    expect(px.x).toBeCloseTo(6, 6);
    expect(px.y).toBeCloseTo(H - 6, 6);
  });
});
