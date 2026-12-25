// A panel whose Y band uPlot MEASURES from its numbers (an imported page's): it shrinks with the page as a stated band does, and a curve
// keeps its scale: where the gap to the neighbour cannot hold numbers and title, the title shrinks first and goes only if that is not enough.
import { describe, expect, it } from "vitest";

import { DROP_TITLE, framedBandPlan, panelBandInfo, scaledAxis, type BandFrame } from "./panelBandScale";

const measured = () => 40;
const Y = { size: measured, labelSize: 30, gap: 5, font: "12px sans-serif", labelFont: "15px sans-serif", label: "Nuclear SLD", ticks: { size: 10 } };

const frame = (l: number): BandFrame => ({ inset: false, out: { l, t: 0, r: 0, b: 0 }, ...panelBandInfo({ axes: [{}, Y] }) });

describe("a measured Y band on a shrunk page", () => {
  const gap = 41;
  const rectsAt = () => [
    { left: 0, top: 0, width: 300, height: 270 },
    { left: 300 + gap, top: 0, width: 300, height: 270 },
  ];

  it("keeps the numbers, and the title too at a smaller size", () => {
    const left = { ...frame(0), out: { l: 0, t: 0, r: 25, b: 0 } };
    const plan = framedBandPlan([left, frame(70)], rectsAt)!;
    expect(plan.yDrop).toEqual([0, 0]);
    expect(plan.yFit?.[1]).toBeLessThan(1);
  });

  it("gives up the title, not the numbers, where no title size fits", () => {
    const left = { ...frame(0), out: { l: 0, t: 0, r: 34, b: 0 } };
    const plan = framedBandPlan([left, frame(70)], rectsAt)!;
    expect(plan.yDrop).toEqual([0, DROP_TITLE]);
  });

  it("measures its numbers in the plan's font instead of keeping the unscaled band", () => {
    const out = scaledAxis(Y as never, 0.65, 0) as unknown as { size: (u: unknown, v: string[]) => number };
    const ctx = { font: "", measureText: (v: string) => ({ width: v.length * 5 }) };
    expect(out.size({ ctx }, ["8"])).toBeLessThan(40);
    expect(out.size({ ctx }, ["-0.0001234"])).toBeGreaterThan(50);
  });
});
