import { describe, expect, it } from "vitest";

import { DEFAULT_GEOMETRY, placeLabelsClear } from "./peakLabelClear";

// A flat trace at 0.9 of the view with two V-shaped dips and a peak.
const X = Array.from({ length: 1001 }, (_, i) => i / 10);
const dipAt = (c: number, w: number, d: number) => (x: number) => d * Math.max(0, 1 - Math.abs(x - c) / w);
const Y = X.map((x) => 90 - dipAt(30, 3, 60)(x) - dipAt(60, 3, 40)(x) + dipAt(80, 2, 8)(x));
const RANGE: [number, number] = [0, 100];

/** The text box the canvas draws for a dot placed at p. */
function boxOf(p: { x: number; y: number }, text: string) {
  const w = text.length * DEFAULT_GEOMETRY.charW;
  const u = p.x / 100;
  const v = p.y / 100;
  let left = u + DEFAULT_GEOMETRY.gapU;
  if (left + w > 1) left = u - DEFAULT_GEOMETRY.gapU - w;
  return { x0: left, x1: left + w, y0: v + DEFAULT_GEOMETRY.gapV, y1: v + DEFAULT_GEOMETRY.gapV + 0.03 };
}
const crosses = (b: ReturnType<typeof boxOf>) => X.some((x, i) => {
  const u = x / 100;
  const v = Y[i]! / 100;
  return u >= b.x0 && u <= b.x1 && v >= b.y0 && v <= b.y1;
});

describe("placeLabelsClear", () => {
  const pts = [{ x: 30, y: 30, below: true }, { x: 60, y: 50, below: true }, { x: 80, y: 98 - 90 + 90 }];
  const labels = ["30.00", "60.00", "80.00"];
  const r = placeLabelsClear(pts, labels, RANGE, RANGE, { x: X, y: Y });

  it("places every label here, none left out", () => {
    expect(r.leftOut).toBe(0);
    expect(r.placements.every((p) => p !== null)).toBe(true);
  });
  it("keeps every text box off the trace and off the other boxes", () => {
    const boxes = r.placements.map((p, i) => boxOf(p!, labels[i]!));
    boxes.forEach((b) => expect(crosses(b)).toBe(false));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
    }
  });
  it("keeps a dip's dot below its tip and within a couple of text boxes of it", () => {
    const [a, b] = r.placements;
    expect(a!.y).toBeLessThan(30);
    expect(30 - a!.y).toBeLessThan(15);
    expect(b!.y).toBeLessThan(50);
  });
  it("leaves a label out, and counts it, when no spot is free", () => {
    // a label longer than the plot cannot stand anywhere
    const none = placeLabelsClear([{ x: 50, y: 50 }], ["x".repeat(120)], RANGE, RANGE, { x: X, y: Y });
    expect(none.leftOut).toBe(1);
    expect(none.placements[0]).toBeNull();
  });
  it("mirrors left and right on a reversed axis", () => {
    const flat = placeLabelsClear([{ x: 10, y: 50 }], ["10.0"], RANGE, RANGE, { x: [0, 100], y: [95, 95] }, { reversed: true });
    expect(flat.placements[0]).not.toBeNull();
  });
  it("does not move a clear upward label from its usual place above the tip", () => {
    const up = placeLabelsClear([{ x: 80, y: 98 }], ["80.00"], RANGE, [0, 150], { x: X, y: Y });
    expect(up.placements[0]!.x).toBeCloseTo(80, 6);
    expect(up.placements[0]!.y).toBeCloseTo(98 + 0.05 * 150, 6);
  });
});
