// The Stat inset's window rules. The refusal words and the window -> frame-fraction mapping are the wire
// fixture `tests/fixtures/wire/stat_inset.json` (Python half: `tests/test_stat_inset.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { InsetView } from "./plotview";
import { resolveWindow, seedWindow, sourceFractions, statInsetRefusal, statInsetWire, zoomedWindow } from "./statInset";

interface Fix {
  refusals: { kind: string; faceted?: boolean; nested?: boolean; broken?: boolean; message: string | null }[];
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

describe("a window over a plot's domain", () => {
  it.each(FIX.windows)("is the fixture's frame fractions for $kind", (c) => {
    expect(sourceFractions(c.domain, c.window)).toEqual(c.fractions);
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
  it("keeps a saved window that still lands on the plot, and re-seeds one that does not", () => {
    expect(resolveWindow(saved({ x: [2, 3], y: [5, 9] }), "histogram", d)).toEqual({ x: [2, 3], y: [5, 9] });
    const stale = resolveWindow(saved({ x: [50, 60], y: [500, 900] }), "histogram", d);
    expect(stale).toEqual(seedWindow("histogram", d));
  });
  it("never lets a saved x narrow a category plot", () => {
    const cat = { x: [0.5, 3.5] as [number, number], y: [0, 10] as [number, number] };
    expect(resolveWindow(saved({ x: [1, 2], y: [2, 4] }), "bar", cat)).toEqual({ x: [0.5, 3.5], y: [2, 4] });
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
  it("narrows only the values of a category plot", () => {
    expect(zoomedWindow("box", win, [0.2, 0.5, 0.6, 0.1])?.x).toEqual([0, 10]);
  });
  it("ignores a click", () => {
    expect(zoomedWindow("histogram", win, [0.5, 0.5, 0.5, 0.5])).toBeNull();
  });
});

describe("the export wire", () => {
  const d = { x: [0.5, 3.5] as [number, number], y: [0, 10] as [number, number] };
  it("names the window, the domain and the flat inset's placement", () => {
    const w = statInsetWire("box", {}, saved({ y: [2, 4], at: [0.1, 0.2, 0.3, 0.3], lines: false }), d);
    expect(w).toEqual({ x: [0.5, 3.5], y: [2, 4], domain: d, at: [0.1, 0.2, 0.3, 0.3], lines: false });
  });
  it("is null where the predicate refuses", () => {
    expect(statInsetWire("box", { faceted: true }, null, d)).toBeNull();
    expect(statInsetWire("qq", {}, null, d)).toBeNull();
    expect(statInsetWire("box", {}, null, null)).toBeNull();
  });
});
