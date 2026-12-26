import { describe, expect, it } from "vitest";

import { editorFrame, MIN_BOX_W, moreFrame } from "./inPlaceText";

const WIN = { left: 0, top: 0, width: 1000, height: 800 };

describe("editorFrame", () => {
  it("stands over the text, wider than it, never narrower than the minimum", () => {
    const f = editorFrame({ left: 100, top: 100, width: 20, height: 14 }, "left", WIN);
    expect(f.width).toBeGreaterThanOrEqual(MIN_BOX_W);
    expect(f.left).toBeLessThanOrEqual(100);
    expect(f.top + f.height / 2).toBeCloseTo(107, 0);
  });
  it("centres a title on its middle", () => {
    const f = editorFrame({ left: 400, top: 300, width: 100, height: 14 }, "center", WIN);
    expect(f.left + f.width / 2).toBeCloseTo(450, 0);
  });
  it("stays inside the viewport", () => {
    const f = editorFrame({ left: 990, top: 795, width: 200, height: 14 }, "left", WIN);
    expect(f.left + f.width).toBeLessThanOrEqual(1000);
    expect(f.top + f.height).toBeLessThanOrEqual(800);
  });
  it("stays inside a plot window narrower than the viewport, and More… flips to the left or below", () => {
    const win = { left: 200, top: 100, width: 500, height: 400 };
    const f = editorFrame({ left: 640, top: 300, width: 40, height: 14 }, "left", win);
    expect(f.left).toBeGreaterThanOrEqual(204);
    expect(f.left + f.width).toBeLessThanOrEqual(696);
    const m = moreFrame(f, win);
    expect(m.left + 64).toBeLessThanOrEqual(696);
    expect(m.left).toBeGreaterThanOrEqual(204);
  });
  it("grows to what the typed text takes, never past the window", () => {
    const at = { left: 100, top: 100, width: 40, height: 14 };
    expect(editorFrame(at, "left", WIN, { width: 400, height: 70 })).toMatchObject({ width: 400, height: 70 });
    const big = editorFrame(at, "left", WIN, { width: 9000, height: 9000 });
    expect(big.width).toBeLessThanOrEqual(WIN.width - 8);
    expect(big.height).toBeLessThanOrEqual(WIN.height - 8);
  });
});

describe("moreFrame under or over a tall box", () => {
  it("uses the button's own height, not the box's", () => {
    const wide = { left: 4, top: 300, width: 990, height: 200 };
    expect(moreFrame(wide, WIN, 64, 20).top).toBe(504);
    expect(moreFrame({ ...wide, top: 590 }, WIN, 64, 20).top).toBe(566);
  });
});
