// The band plan of a framed Origin page whose narrow gaps cannot hold the X numbers of the upper panels: they are drawn
// as sharing the axis of the panel below (tick marks kept, no numbers) and the page's text keeps its size.

import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "../../lib/multipanel";
import { framedBandPlanFor, placeFramedPanels } from "./spatialFrameFit";

const panel = (row: number, gap: number, xLim: [number, number] = [0, 1]) =>
  ({ row, col: 0, xLim, pageRect: { left: 0.1, top: 0.05 + row * (0.27 + gap), width: 0.8, height: 0.27 }, pageAspect: 4 / 3 }) as unknown as SpatialPanel;
const info = { xTick: 0.6, yTick: 0.6, xTitleLen: 40, yTitleLen: 40, xTitlePx: 14, yTitlePx: 14, xLines: 1, yLines: 1 };
const plan = (panels: SpatialPanel[]) =>
  framedBandPlanFor(800, 600, panels, "page", null, panels.map(() => ({ l: 54, t: 8, r: 8, b: 50 })), panels.map(() => info));

describe("framedBandPlanFor: gaps too narrow for the X numbers", () => {
  it("keeps the text size and names the panels that leave their numbers to the one below", () => {
    const got = plan([0, 1, 2].map((r) => panel(r, 0.02)))!;
    expect(got.scale).toBe(1);
    expect(got.lost).toEqual([0, 1]);
    expect(got.xDrop).toEqual([0, 0, 0]); // drawn as a shared axis, not as a dropped band
  });
  it("a panel with another X range than the one below still shrinks and drops", () => {
    const got = plan([panel(0, 0.02, [0, 5]), panel(1, 0.02), panel(2, 0.02)])!;
    expect(got.scale).toBeLessThan(1);
    expect(got.lost).toEqual([1]);
    expect(got.xDrop[0]).toBeGreaterThan(0);
  });
  it("wide gaps need no plan", () => {
    expect(plan([0, 1].map((r) => panel(r, 0.2)))).toBeNull();
  });
});

// round three, finding 7: a top inset of 0 clipped away the whole legend standing above a panel cut at the page's edge
describe("placeFramedPanels: a panel cut at the page edge", () => {
  it("cuts only the right and bottom, never what stands above", () => {
    const div = document.createElement("div");
    const past = { ...panel(0, 0.02), pageRect: { left: 0.5, top: 0.2, width: 0.6, height: 0.6 } } as SpatialPanel;
    placeFramedPanels(900, 700, [past], "page", null, [div], [{ setSize: () => {}, root: div, over: div } as never]);
    expect(div.style.clipPath).toMatch(/^inset\(-9999px [\d.]+px [\d.]+px -9999px\)$/);
  });
});
