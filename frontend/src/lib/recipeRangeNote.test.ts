import { describe, expect, it } from "vitest";

import { hiddenRangeNote } from "./recipeRangeNote";
import type { Dataset } from "./types";

const ds = (time: number[]): Dataset => ({ id: "d", name: "d", data: { time, values: time.map((t) => [t]), labels: ["y"], units: [""], metadata: {} } });
const scan = Array.from({ length: 100 }, (_, i) => 0.005 + i * 0.00165); // 0.005 .. 0.17

describe("hiddenRangeNote", () => {
  it("names a fixed X range that hides most of the data", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [0.005, 0.03], yLim: null })).toContain("fixed X range");
  });
  it("is silent when the range leaves most of the data visible, or the axis autoscales", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [0, 0.2], yLim: null })).toBe("");
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: null, yLim: null })).toBe("");
  });
  it("names a fixed Y range that hides the data when the view has no explicit channel pick (it plots the default curves)", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: null, yLim: [10, 20] })).toContain("fixed Y range 10 to 20");
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [0, 0.2], yLim: [0, 1000] })).toBe("");
  });
  it("names both axes when both fixed ranges hide the data, and checks the right axis against its own range", () => {
    const note = hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [0.005, 0.03], yLim: [10, 20] });
    expect(note).toMatch(/fixed X range.*; its fixed Y range/);
    const two: Dataset = { id: "d", name: "d", data: { time: scan, values: scan.map((t) => [t, t * 1000]), labels: ["a", "b"], units: ["", ""], metadata: {} } };
    const view = { xKey: null, yKeys: [0, 1], y2Keys: [1], xLim: null, yLim: [0, 1] as [number, number], y2Lim: [0, 1] as [number, number] };
    expect(hiddenRangeNote(two, view)).toMatch(/fixed right Y range 0 to 1 hides/); // b runs to 170, a stays inside 0..1
    expect(hiddenRangeNote(two, view)).not.toMatch(/fixed Y range/);
  });
  it("checks the Y range over the plotted channels", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: [0], xLim: null, yLim: [10, 20] })).toContain("fixed Y range");
  });
});
