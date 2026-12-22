import { describe, expect, it } from "vitest";

import { absorptionInUse, drawBlocks, dropIndex, filmSeries, layerHeights, shownColumns, tiedCells, tiedKey } from "./layerLook";
import { layer } from "./modelPane.testkit";
import { visibleFields } from "./modelPaneView";

const stack = () => [layer("layer-0", "Air", 0, 0), layer("layer-1", "A", 100), layer("layer-2", "B", 400), layer("layer-3", "Si", 0)];

describe("the absorption column cannot hide a value that is in use", () => {
  it("hides only while every value is 0, fixed, unbounded and unconstrained", () => {
    expect(absorptionInUse(stack(), [])).toBe(false);
    expect(shownColumns(visibleFields(false), false)).not.toContain("isld");
    expect(shownColumns(visibleFields(false), true)).toContain("isld");
  });

  const cases: [string, (l: ReturnType<typeof stack>) => void, { id: string; target: string; expr: string }[]][] = [
    ["a value", (l) => void (l[1].isld.value = 1e-7), []],
    ["a free value", (l) => void (l[2].isld.vary = true), []],
    ["a lower bound", (l) => void (l[1].isld.min = 0), []],
    ["an upper bound", (l) => void (l[1].isld.max = 1e-6), []],
    ["a value in the substrate", (l) => void (l[3].isld.value = 2e-7), []],
    ["a sample's own value", (l) => void (l[1].perSample.S2 = { isld: { value: 0, vary: false, min: null, max: null } }), []],
    ["graded absorption knots", (l) => void (l[1].graded = { knots: [1, 2], method: "pchip", isld: [0, 0] }), []],
    ["an absorption knot setting", (l) => void (l[1].knotSettings = { isld0: { vary: true } }), []],
    ["a constraint on it", () => undefined, [{ id: "c", target: "L1.isld", expr: "L2.isld" }]],
    ["a constraint on it for a sample", () => undefined, [{ id: "c", target: "S2.L1.isld", expr: "0" }]],
  ];
  it.each(cases)("shows the column for %s", (_n, edit, constraints) => {
    const l = stack();
    edit(l);
    expect(absorptionInUse(l, constraints)).toBe(true);
  });
});

describe("the drawing", () => {
  it("fills exactly its height, in proportion to thickness with a readable minimum", () => {
    const l = stack();
    const h = layerHeights(l, 104);
    expect(h.reduce((a, b) => a + b, 0) + 2 * 3).toBeCloseTo(104, 5);
    expect(h[2]).toBeGreaterThan(h[1]);
    l[1].thickness.value = 1;
    l[2].thickness.value = 5000;
    expect(Math.min(...layerHeights(l, 104).slice(1, 3))).toBeGreaterThanOrEqual(10 - 1e-9);
  });

  it("reads its heights from a list of blocks (one per row for now)", () => {
    expect(drawBlocks(stack())).toEqual([0, 1, 2, 3].map((i) => ({ first: i, last: i, count: 1 })));
    expect(dropIndex(stack(), 1, 1000, 104)).toBe(2);
  });

  it("gives a film one colour for good, whatever its position", () => {
    expect(filmSeries("layer-1")).toBe(filmSeries("layer-1"));
    const colours = ["layer-1", "layer-2", "layer-3", "layer-4"].map(filmSeries);
    expect(new Set(colours).size).toBe(4);
    expect(colours.every((c) => c >= 2 && c <= 8)).toBe(true);
  });
});

describe("tied cells", () => {
  it("maps a constraint's target to its layer and sample, per stack", () => {
    const l = stack();
    const cs = [
      { id: "1", target: "L2.thickness", expr: "L1.thickness" },
      { id: "2", target: "S2.L1.sld", expr: "L1.sld" },
      { id: "3", target: "B.L1.sld", expr: "L1.sld" },
    ];
    const f = (t: string) => t.toUpperCase();
    const first = tiedCells(cs, l, f);
    expect(first.get(tiedKey("layer-2", "S1", "thickness"))).toBe("L1.THICKNESS");
    expect(first.get(tiedKey("layer-1", "S2", "sld"))).toBe("L1.SLD");
    expect(first.size).toBe(2);
    expect([...tiedCells(cs, l, f, "B").keys()]).toEqual([tiedKey("layer-1", "S1", "sld")]);
  });

  it("marks a constraint on every field a layer has, the magnetisation angle included", () => {
    for (const field of visibleFields(true, true)) {
      const got = tiedCells([{ id: "c", target: `L1.${field}`, expr: "1" }], stack(), (t) => t);
      expect([...got.keys()], field).toEqual([tiedKey("layer-1", "S1", field)]);
    }
  });
});
