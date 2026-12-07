import { describe, expect, it } from "vitest";
import { barLegendBand, barLegendCorner, barLegendWire, withBarLegendObjects } from "./statBarLegendPlace";
import { FIGURE_NOTE_ID } from "../../lib/statNotePin";
import type { Annotation } from "../../lib/types";
import type { StatDrawData } from "./statRender";

const cell = (mean: number) => ({ mean, n: 5, sem: 1, err: 1 });
const draw = (extra: Record<string, unknown> = {}): Extract<StatDrawData, { mode: "bar" }> => ({
  mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showLegend: true,
  data: { seriesLabels: ["C", "M", "L"], groups: [0, 1, 2].map((i) => ({ label: `g${i}`, series: [cell(10 + i), cell(12 + i), cell(14 + i)] })) },
  valueRange: [0, 40], ...extra,
} as unknown as Extract<StatDrawData, { mode: "bar" }>);
const note = (x: number, y: number, text = "a"): Annotation => ({ id: `${FIGURE_NOTE_ID}1`, x, y, text, anchor: "data" }) as unknown as Annotation;

describe("bar legend corner", () => {
  it("decides nothing for a plot with no note and no mark: the legend stays as it was, the request carries no corner", () => {
    expect(barLegendCorner(draw())).toBeNull();
    expect(barLegendWire(draw())).toEqual({});
  });

  it("keeps the upper right when nothing stands there, and the request says so", () => {
    const d = withBarLegendObjects(draw(), [note(1, 20)], []) as ReturnType<typeof draw>;
    expect(barLegendCorner(d)).toBe("upper right");
    expect(barLegendWire(d)).toEqual({ legend_loc: "upper right" });
  });

  it("moves to the upper left when a letter stands in the upper right (screen and request alike)", () => {
    const d = withBarLegendObjects(draw(), [note(3.27, 36)], []) as ReturnType<typeof draw>;
    expect(barLegendCorner(d)).toBe("upper left");
    expect(barLegendWire(d)).toEqual({ legend_loc: "upper left" });
  });

  it("avoids the comparison letters of the stage too", () => {
    const d = draw({ data: { seriesLabels: ["Control", "Medium", "Low group of mice"], groups: [0, 1, 2].map((i) => ({ label: `g${i}`, series: [cell(10 + i), cell(12 + i), cell(14 + i)] })) }, comparisons: { note: "", tick: 1, brackets: [], letters: [{ slot: 2, y: 36, text: "a" }] } });
    expect(barLegendCorner(d)).toBe("upper left");
  });

  it("ignores a legend that is off or a single series", () => {
    const d = withBarLegendObjects(draw(), [note(3.27, 36)], []);
    expect(barLegendCorner({ ...(d as ReturnType<typeof draw>), showLegend: false })).toBeNull();
  });

  it("goes outside, right of the frame, when no corner is free of marks and bars", () => {
    const d = withBarLegendObjects(draw(), [note(3.27, 36), note(0.7, 38, "(b)")], []) as ReturnType<typeof draw>;
    expect(barLegendCorner(d)).toBe("outside");
    expect(barLegendWire(d)).toEqual({ legend_loc: "outside" });
    expect(barLegendBand(d)).toBeGreaterThan(30);
    expect(barLegendBand(draw())).toBe(0); // a plot nobody touched reserves nothing
  });
});
