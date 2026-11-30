// A category plot's inset paints the plot's own draw cut to the run of categories its window covers
// (`sliceCategories`): every per-category array moves together, an empty slot stays where it was, and
// the axis slots point at the new group indices.
import { describe, expect, it } from "vitest";

import type { AxisSlot } from "../../lib/groupAxis";
import type { BoxStat } from "../../lib/statstage";
import { statInsetDomain, insetDraw } from "./statInsetDomain";
import { sliceCategories } from "./statInsetSlice";
import type { StatDrawData } from "./statRender";

const box = (label: string, mean: number): BoxStat => ({ label, q1: 1, median: 2, q3: 3, whislo: 0, whishi: 4, fliers: [], mean, sem: 0.1, ci_lo: 1, ci_hi: 3, n: 5 }) as never;
const slot = (label: string, group: number | null): AxisSlot => ({ label, group, n: group === null ? 0 : 5, nonFinite: 0, excluded: 0, absent: group === null });
type Box = Extract<StatDrawData, { mode: "box" }>;
const labelsOf = (d: StatDrawData) => (d.mode === "box" ? d.boxes.map((b) => b.label) : d.mode === "violin" ? d.violins.map((v) => v.label) : d.mode === "bar" ? d.data.groups.map((g) => g.label) : []);

// axis: A, B, (empty C), D, E  ->  groups 0..3 sit at slots 0, 1, 3, 4
const withEmpty = (): Box => ({
  mode: "box", valueLabel: "v", groupLabel: "g",
  boxes: [box("A", 10), box("B", 11), box("D", 13), box("E", 14)],
  points: [0, 1, 2, 3].map((i) => ({ label: "x", points: [{ value: i, rowIndex: i }] })) as never,
  colorLevels: [0, 1, 3, 4],
  slots: [slot("A", 0), slot("B", 1), slot("C", null), slot("D", 2), slot("E", 3)],
});

describe("sliceCategories", () => {
  it("cuts the groups, their points and colour levels and renumbers the axis slots", () => {
    const d = withEmpty();
    expect(statInsetDomain(d)?.x).toEqual([0.5, 5.5]);
    const cut = sliceCategories(d, [1.5, 4.5], [0.5, 5.5]) as Box; // slots 1..3: B, empty, D
    expect(labelsOf(cut)).toEqual(["B", "D"]);
    expect(cut.points?.map((p) => p.points[0].value)).toEqual([1, 2]);
    expect(cut.colorLevels).toEqual([1, 3]);
    expect(cut.slots?.map((s) => [s.label, s.group])).toEqual([["B", 0], ["C", null], ["D", 1]]);
    expect(statInsetDomain(cut)?.x).toEqual([0.5, 3.5]); // three slots: the run's own axis
  });
  it("is the draw itself for the whole run, a histogram, and a window that is no run", () => {
    const d = withEmpty();
    expect(sliceCategories(d, [0.5, 5.5], [0.5, 5.5])).toBe(d);
    expect(sliceCategories(d, [1.0, 4.5], [0.5, 5.5])).toBe(d);
    const hist = { mode: "histogram", edges: [0, 1], counts: [1], density: false, valueLabel: "v" } as StatDrawData;
    expect(sliceCategories(hist, [0.5, 1.5], [0, 1])).toBe(hist);
  });
  it("without axis slots cuts group k at slot k", () => {
    const d: Box = { mode: "box", valueLabel: "v", groupLabel: "g", boxes: [box("A", 1), box("B", 2), box("C", 3)] };
    const cut = sliceCategories(d, [1.5, 3.5], [0.5, 3.5]) as Box;
    expect(labelsOf(cut)).toEqual(["B", "C"]);
    expect(cut.slots).toBeNull();
  });
  it("cuts a violin with its boxes, and a bar's categories from x = k", () => {
    const v: StatDrawData = {
      mode: "violin", valueLabel: "v", groupLabel: "g",
      violins: ["A", "B", "C"].map((label, i) => ({ label, x: [0, 1], density: [1, 1], quartiles: [1, 2, 3], n: i + 1 })),
      boxes: [box("A", 1), box("B", 2), box("C", 3)],
    } as never;
    const vc = sliceCategories(v, [0.5, 2.5], [0.5, 3.5]);
    expect(labelsOf(vc)).toEqual(["A", "B"]);
    expect(vc.mode === "violin" && vc.boxes?.map((b) => b.label)).toEqual(["A", "B"]);
    const bar: StatDrawData = {
      mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false, colorLevels: [0, 1, 2, 3],
      data: { seriesLabels: ["s"], groups: ["a", "b", "c", "d"].map((label) => ({ label, series: [{ mean: 1, sem: 0.1, n: 3 }] })) },
    } as never;
    const bc = sliceCategories(bar, [0.5, 2.5], [-0.5, 3.5]); // categories 1 and 2 (bar category k sits at x = k)
    expect(labelsOf(bc)).toEqual(["b", "c"]);
    expect(bc.mode === "bar" && bc.colorLevels).toEqual([1, 2]);
  });
  it("insetDraw paints the run, over the window's values, with no selection or comparisons", () => {
    const d = withEmpty();
    const idraw = insetDraw(d, { x: [1.5, 4.5], y: [2, 3] }, [0.5, 5.5]) as Box;
    expect(labelsOf(idraw)).toEqual(["B", "D"]);
    expect(idraw.view).toEqual({ y: [2, 3] });
    expect(idraw.showN).toBe(false);
    expect(labelsOf(insetDraw(d, { x: [0.5, 5.5], y: [2, 3] }, [0.5, 5.5]))).toEqual(["A", "B", "D", "E"]);
  });
});
