// The Stat inset's window rules. The refusal words and the window -> frame-fraction mapping are the wire
// fixture `tests/fixtures/wire/stat_inset.json` (Python half: `tests/test_stat_inset.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { InsetView } from "./plotview";
import { resolveWindow, seedWindow, type StatInsetMode, sourceFractions, statInsetRefusal, statInsetWire, zoomedWindow } from "./statInset";
import { categoryRun, snapToCategories } from "./statInsetCategories";

interface Fix {
  refusals: { kind: string; faceted?: boolean; nested?: boolean; broken?: boolean; message: string | null }[];
  category_windows: { kind: string; domain: { x: [number, number] }; x: [number, number]; message: string | null; run: [number, number] | null }[];
  carried_windows: { kind: string; domain: { x: [number, number]; y: [number, number] }; saved: { stat?: string; x: [number, number]; y: [number, number] }; window: { x: [number, number]; y: [number, number] } }[];
  windows: { kind: string; domain: { x: [number, number]; y: [number, number] }; window: { x: [number, number]; y: [number, number] }; fractions: number[] }[];
}
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/stat_inset.json"), "utf-8")) as Fix;
const saved = (p: Partial<InsetView>): InsetView => ({ x: [0, 1], y: null, yZoom: false, at: [0.5, 0.1, 0.4, 0.4], lines: true, ...p });

describe("the refusal predicate", () => {
  it.each(FIX.refusals)("says the fixture's words for $kind", (c) => {
    expect(statInsetRefusal(c.kind, { faceted: c.faceted, nested: c.nested, broken: c.broken })).toBe(c.message);
  });
});

describe("a category plot's x window is a run of whole categories", () => {
  it.each(FIX.category_windows)("says the fixture's words for $kind $x", (c) => {
    expect(statInsetRefusal(c.kind, { window: { x: c.x, domainX: c.domain.x } })).toBe(c.message);
    if (c.kind !== "histogram") expect(categoryRun(c.x, c.domain.x)).toEqual(c.run);
  });
  it("widens a dragged range to the nearest category edges, never past the graph", () => {
    expect(snapToCategories([1.7, 3.3], [0.5, 4.5])).toEqual([1.5, 3.5]);
    expect(snapToCategories([2.0, 2.2], [0.5, 4.5])).toEqual([1.5, 2.5]); // inside one category: that category
    expect(snapToCategories([-3, 99], [-0.5, 3.5])).toEqual([-0.5, 3.5]);
  });
});

describe("a window over a graph's domain", () => {
  it.each(FIX.windows)("is the fixture's frame fractions for $kind", (c) => {
    expect(sourceFractions(c.domain, c.window)).toEqual(c.fractions);
  });
});

describe("a saved window belongs to one Stat kind", () => {
  it.each(FIX.carried_windows)("resolves to the fixture's window for $kind given $saved", (c) => {
    const w = resolveWindow(saved(c.saved), c.kind as StatInsetMode, c.domain);
    expect(w.x[0]).toBeCloseTo(c.window.x[0]);
    expect(w.x[1]).toBeCloseTo(c.window.x[1]);
    expect(w.y[0]).toBeCloseTo(c.window.y[0]);
    expect(w.y[1]).toBeCloseTo(c.window.y[1]);
  });
  it("exports the seed, not the window another kind left behind (the wire the route reads)", () => {
    const hist = saved({ stat: "histogram", x: [2, 4], y: [4, 16] });
    const wire = statInsetWire("bar", {}, hist, { x: [-0.5, 3.5], y: [0, 10] });
    expect(wire?.y[0]).toBeCloseTo(3.5);
    expect(wire?.y[1]).toBeCloseTo(6.5);
  });
});

describe("the opening window", () => {
  const d = { x: [0, 10] as [number, number], y: [0, 40] as [number, number] };
  it("magnifies a histogram's X (central 30 %) and keeps its whole count axis", () => {
    const s = seedWindow("histogram", d);
    expect(s.x[0]).toBeCloseTo(3.5);
    expect(s.x[1]).toBeCloseTo(6.5);
    expect(s.y).toEqual([0, 40]);
  });
  it("magnifies a category plot's values only", () => {
    const s = seedWindow("box", { x: [0.5, 3.5], y: [0, 10] });
    expect(s.x).toEqual([0.5, 3.5]);
    expect(s.y[0]).toBeCloseTo(3.5);
    expect(s.y[1]).toBeCloseTo(6.5);
  });
  it("keeps a saved window that still lands on the graph, and re-seeds one that does not", () => {
    expect(resolveWindow(saved({ stat: "histogram", x: [2, 3], y: [5, 9] }), "histogram", d)).toEqual({ x: [2, 3], y: [5, 9] });
    const stale = resolveWindow(saved({ stat: "histogram", x: [50, 60], y: [500, 900] }), "histogram", d);
    expect(stale).toEqual(seedWindow("histogram", d));
  });
  it("never lets an x that is no run of whole categories narrow a category plot", () => {
    const cat = { x: [0.5, 3.5] as [number, number], y: [0, 10] as [number, number] };
    expect(resolveWindow(saved({ stat: "bar", x: [1, 2], y: [2, 4] }), "bar", cat)).toEqual({ x: [0.5, 3.5], y: [2, 4] });
  });
  it("keeps a saved run of whole categories on a category plot", () => {
    const cat = { x: [0.5, 4.5] as [number, number], y: [0, 10] as [number, number] };
    expect(resolveWindow(saved({ stat: "box", x: [1.5, 3.5], y: [2, 4] }), "box", cat)).toEqual({ x: [1.5, 3.5], y: [2, 4] });
    expect(resolveWindow(saved({ stat: "violin", x: [0.5, 4.5], y: [2, 4] }), "violin", cat).x).toEqual([0.5, 4.5]);
  });
});

describe("a drag on the inset", () => {
  const win = { x: [0, 10] as [number, number], y: [0, 100] as [number, number] };
  it("narrows both axes of a histogram, in y-UP fractions of its plot area", () => {
    const z = zoomedWindow("histogram", win, [0.2, 0.5, 0.6, 0.1]);
    expect(z?.x).toEqual([2, 6]);
    expect(z?.y[0]).toBeCloseTo(10);
    expect(z?.y[1]).toBeCloseTo(50);
  });
  it("narrows only the values of a category plot given no domain, and of a mostly vertical drag", () => {
    expect(zoomedWindow("box", win, [0.2, 0.5, 0.6, 0.1])?.x).toEqual([0, 10]);
    const cat = { x: [0.5, 4.5] as [number, number], y: [0, 100] as [number, number] };
    expect(zoomedWindow("box", cat, [0.3, 0.5, 0.31, 0.1], cat.x)?.x).toEqual([0.5, 4.5]);
  });
  it("widens a category plot's dragged x to whole categories", () => {
    const cat = { x: [0.5, 4.5] as [number, number], y: [0, 100] as [number, number] };
    const z = zoomedWindow("box", cat, [0.3, 0.5, 0.7, 0.1], cat.x);
    expect(z?.x).toEqual([1.5, 3.5]);
    expect(z?.y[1]).toBeCloseTo(50);
    expect(zoomedWindow("bar", { x: [-0.5, 3.5], y: [0, 100] }, [0.3, 0.5, 0.7, 0.1], [-0.5, 3.5])?.x).toEqual([0.5, 2.5]);
  });
  it("ignores a click", () => {
    expect(zoomedWindow("histogram", win, [0.5, 0.5, 0.5, 0.5])).toBeNull();
  });
});

describe("the export wire", () => {
  const d = { x: [0.5, 3.5] as [number, number], y: [0, 10] as [number, number] };
  it("names the window, the domain and the flat inset's placement", () => {
    const w = statInsetWire("box", {}, saved({ stat: "box", y: [2, 4], at: [0.1, 0.2, 0.3, 0.3], lines: false }), d);
    expect(w).toEqual({ x: [0.5, 3.5], y: [2, 4], domain: d, at: [0.1, 0.2, 0.3, 0.3], lines: false });
  });
  it("names a run of categories when the saved window is one, and the whole axis when it is not", () => {
    const four = { x: [0.5, 4.5] as [number, number], y: [0, 10] as [number, number] };
    expect(statInsetWire("box", {}, saved({ stat: "box", x: [1.5, 3.5], y: [2, 4] }), four)?.x).toEqual([1.5, 3.5]);
    expect(statInsetWire("box", {}, saved({ stat: "box", x: [1.7, 3.3], y: [2, 4] }), four)?.x).toEqual([0.5, 4.5]);
  });
  it("is null where the predicate refuses", () => {
    expect(statInsetWire("box", { faceted: true }, null, d)).toBeNull();
    expect(statInsetWire("qq", {}, null, d)).toBeNull();
    expect(statInsetWire("box", {}, null, null)).toBeNull();
  });
});
