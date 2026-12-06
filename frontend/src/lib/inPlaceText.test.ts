import { describe, expect, it } from "vitest";

import { editorFrame, lineCount, MIN_BOX_W } from "./inPlaceText";

describe("editorFrame", () => {
  it("stands over the text, wider than it, never narrower than the minimum", () => {
    const f = editorFrame({ left: 100, top: 100, width: 20, height: 14 }, "left", 1000, 800);
    expect(f.width).toBeGreaterThanOrEqual(MIN_BOX_W);
    expect(f.left).toBeLessThanOrEqual(100);
    expect(f.top + f.height / 2).toBeCloseTo(107, 0);
  });
  it("centres a title on its middle", () => {
    const f = editorFrame({ left: 400, top: 300, width: 100, height: 14 }, "center", 1000, 800);
    expect(f.left + f.width / 2).toBeCloseTo(450, 0);
  });
  it("stays inside the viewport", () => {
    const f = editorFrame({ left: 990, top: 795, width: 200, height: 14 }, "left", 1000, 800);
    expect(f.left + f.width).toBeLessThanOrEqual(1000);
    expect(f.top + f.height).toBeLessThanOrEqual(800);
  });
  it("counts lines", () => expect(lineCount("a\nb\nc")).toBe(3));
});
