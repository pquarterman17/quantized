import { describe, expect, it } from "vitest";

import { canvasToView, viewToCanvas } from "./uplotTurnView";

// A turned plot 1040 wide and 760 tall at (246, 17) on a 1318 x 815 canvas: its upright view has the sizes crossed.
const view = { bbox: { left: 246, top: 17, width: 760, height: 1040 } };

describe("the upright view of a turned plot and the canvas", () => {
  it("a point of the view lands where the view's canvas transform puts it (e - vy, f - vx)", () => {
    // TEA Graph9's caption: view (208, 716) is on the canvas's bottom edge, at x 587; it was tested through `canvasToView` and culled as off the canvas
    expect(viewToCanvas(view, 208, 716)).toEqual({ x: 587, y: 815 });
  });

  it("canvasToView is its inverse, and the two differ on a canvas that is not square", () => {
    const p = viewToCanvas(view, 208, 716);
    expect(canvasToView(view, p.x, p.y)).toEqual({ x: 208, y: 716 });
    expect(canvasToView(view, 208, 716)).not.toEqual(viewToCanvas(view, 208, 716));
  });
});
