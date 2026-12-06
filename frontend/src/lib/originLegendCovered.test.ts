import { describe, expect, it } from "vitest";
import { coveredLegendPanels } from "./originLegendCovered";
import type { OriginFigure } from "./originFigureTypes";

const fig = (legend_pos: { x: number; y: number } | null) =>
  ({ legend_pos, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 100, y_log: false }) as unknown as OriginFigure;
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
const figs = (a: OriginFigure) => new Map([["a", a]]);

describe("coveredLegendPanels", () => {
  const over = [
    { pageRect: rect(0.1, 0.1, 0.6, 0.6), sourceFigureIds: ["a"] },
    { pageRect: rect(0.5, 0.5, 0.4, 0.4), sourceFigureIds: ["b"] },
  ];
  it("hides a legend placed outside its frame under an overlapping layer", () => {
    expect([...coveredLegendPanels(over, figs(fig({ x: 0.1, y: 130 })))]).toEqual([0]);
  });
  it("keeps a legend placed inside its frame", () => {
    expect(coveredLegendPanels(over, figs(fig({ x: 0.1, y: 80 }))).size).toBe(0);
  });
  it("keeps every legend when no layer overlaps another", () => {
    const side = [{ ...over[0] }, { pageRect: rect(0.75, 0.1, 0.2, 0.6), sourceFigureIds: ["b"] }];
    expect(coveredLegendPanels(side, figs(fig({ x: 0.1, y: 130 }))).size).toBe(0);
  });
});
