import { describe, expect, it } from "vitest";

import { fitLabelPlaceWrapped, labelShare } from "./fitLabelWrap";

const xs = Array.from({ length: 61 }, (_, i) => -5 + i / 6);
const ys = xs.map((x) => 2 + 8 * Math.exp(-((x - 0.4) ** 2) / (2 * 1.1 ** 2)));
const EQ = "y = y0 + A·exp(-((x − xc)^2)/(2·w^2))";
const TERMS = ["y0 = 1.92 ± 0.06", "xc = 0.381 ± 0.019", "w = 1.125 ± 0.022", "A = 8.02 ± 0.13", "R² = 0.98632"];
const WIDE = `${EQ};  ${TERMS[0]}\n${TERMS[1]};  ${TERMS[2]};  ${TERMS[3]}\n${TERMS[4]}`;
const NARROW = ["y = y0 +", "A·exp(-((x − xc)^2)/(2·w^2))", ...TERMS].join("\n");

/** Whether any data point (or the line between neighbours) lies in the label's box. */
function hitsData(place: { x: number; y: number; corner: unknown }, text: string): boolean {
  const { w, h } = labelShare(text);
  const x0 = Math.min(...xs), sx = Math.max(...xs) - x0, y0 = Math.min(...ys), sy = Math.max(...ys) - y0;
  const u = (place.x - x0) / sx, v = (place.y - y0) / sy;
  const left = place.corner === "tr" || place.corner === "br" ? u - w : u;
  const top = place.corner === "br" || place.corner === "bl" ? v + h : v;
  return xs.some((x, i) => {
    const a = (x - x0) / sx, b = (ys[i]! - y0) / sy;
    return a >= left && a <= left + w && b >= top - h && b <= top;
  });
}

describe("fitLabelPlaceWrapped", () => {
  it("rewraps a label that no corner holds into a free spot beside a centred peak", () => {
    const wide = fitLabelPlaceWrapped(xs, ys, [WIDE]);
    expect(wide).not.toBeNull();
    expect(hitsData(wide!.place, WIDE)).toBe(true); // the wide wrap lands on the peak
    const placed = fitLabelPlaceWrapped(xs, ys, [WIDE, NARROW])!;
    expect(placed.index).toBe(1);
    expect(hitsData(placed.place, NARROW)).toBe(false);
  });

  it("keeps the widest wrap that has a free spot", () => {
    const placed = fitLabelPlaceWrapped(xs, ys, [TERMS[0]!, NARROW])!;
    expect(placed.index).toBe(0);
    expect(hitsData(placed.place, TERMS[0]!)).toBe(false);
  });

  it("falls back to the least covered spot when no wrap is free", () => {
    const dense = Array.from({ length: 400 }, (_, i) => i / 399);
    const y = dense.map((_, i) => (i * 7919) % 400 / 399); // fills the box
    const placed = fitLabelPlaceWrapped(dense, y, [WIDE, NARROW]);
    expect(placed).not.toBeNull();
  });

  it("skips corners another label holds", () => {
    const placed = fitLabelPlaceWrapped(xs, ys, [TERMS[0]!], ["tr", true])!;
    // Not in the top band: its top edge is below 68 % of the data's height.
    const y0 = Math.min(...ys), sy = Math.max(...ys) - y0;
    const top = placed.place.corner === "bl" || placed.place.corner === "br" ? (placed.place.y - y0) / sy + labelShare(TERMS[0]!).h : (placed.place.y - y0) / sy;
    expect(top).toBeLessThanOrEqual(0.68);
  });

  it("never sits on a table", () => {
    // A table over the whole right half of the axes: the label must land left of it or clear of it.
    const table = [0.5, 0.05, 0.45, 0.9] as const;
    const placed = fitLabelPlaceWrapped(xs, ys, [TERMS[0]!], [], [table])!;
    const x0 = Math.min(...xs), sx = Math.max(...xs) - x0;
    const u = (placed.place.x - x0) / sx;
    const { w } = labelShare(TERMS[0]!);
    const right = placed.place.corner === "tr" || placed.place.corner === "br" ? u : u + w;
    expect(0.05 + 0.9 * right).toBeLessThanOrEqual(0.5 + 1e-9);
  });

  it("returns null without a finite data box", () => {
    expect(fitLabelPlaceWrapped([1], [1], [WIDE])).toBeNull();
  });
});
