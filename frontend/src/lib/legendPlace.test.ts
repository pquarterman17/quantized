import { describe, expect, it } from "vitest";

import { CORNER_INSET, placeLegend } from "./legendPlace";

const frame = { left: 100, top: 50, width: 400, height: 200 };
const box = (left: number, top: number) => ({ left, top, width: 100, height: 40 });

describe("placeLegend", () => {
  it("keeps a free place as fractions of the frame", () => {
    expect(placeLegend(box(200, 100), frame)).toEqual({ left: 200, top: 100, xy: [0.25, 0.25] });
  });
  it.each([
    [box(105, 55), "nw"],
    [box(395, 62), "ne"],
    [box(100, 215), "sw"],
    [box(999, 999), "se"],
  ])("snaps to a corner position", (b, corner) => {
    const got = placeLegend(b, frame);
    expect(got).toMatchObject({ corner });
    expect(Math.abs(got.left - frame.left) % (frame.width - 100 - 2 * CORNER_INSET)).toBeCloseTo(CORNER_INSET);
  });
  it("stays inside the frame, aligned to one side when only that side is near", () => {
    expect(placeLegend(box(-500, 130), frame)).toEqual({ left: 108, top: 130, xy: [0.02, 0.4] });
    expect(placeLegend(box(200, -500), frame)).toMatchObject({ left: 200, top: 58 });
  });
  it("a box bigger than the frame starts at the frame's corner", () => {
    expect(placeLegend({ left: 300, top: 300, width: 900, height: 900 }, frame)).toMatchObject({ left: 100, top: 50 });
  });
});
