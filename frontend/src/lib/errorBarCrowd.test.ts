// S18 A-4: bars of a dense curve stand a pixel apart and buried the line; they are drawn under it, thinner, capless,
// lighter. A sparse series, or one with a bar style set on purpose, is drawn as before.
import { describe, expect, it } from "vitest";

import { CROWD_TOTAL, crowdedBars } from "./errorBarCrowd";
import { drawErrorBars } from "./uplotErrorDraw";

function fakeU(n: number, width = 600, qzErr?: object) {
  const xs = Array.from({ length: n }, (_, i) => i);
  const ys = xs.map((i) => Math.sin(i));
  const sets: string[] = [];
  let strokes = 0;
  let fills = 0;
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "stroke" ? () => { strokes++; } : k === "fill" ? () => { fills++; } : () => undefined),
    set: (t, k: string, v) => ((t[k] = v), sets.push(`${k}=${String(v)}`), true),
  });
  const u = {
    ctx, bbox: { left: 0, top: 0, width, height: 100 }, data: [xs, ys],
    scales: { x: { min: 0, max: n - 1 } },
    series: [{}, { scale: "y", show: true, qzErr }],
    valToPos: (v: number) => v,
  };
  return { u: u as never, sets, get strokes() { return strokes; }, get fills() { return fills; }, errs: new Map([[1, xs.map(() => 0.1)]]) };
}

describe("crowdedBars", () => {
  it("is true under 3 px between bars and false above", () => {
    expect(crowdedBars(fakeU(1000).u, 1)).toBe(true); // 0.6 px
    expect(crowdedBars(fakeU(100).u, 1)).toBe(false); // 6 px
    expect(crowdedBars(fakeU(201).u, 1)).toBe(true); // 2.98 px
    expect(crowdedBars(fakeU(199).u, 1)).toBe(false); // 3.02 px
  });
  it("never thins bars styled on purpose", () => {
    expect(crowdedBars(fakeU(1000, 600, { width: 1 }).u, 1)).toBe(false);
    expect(crowdedBars(fakeU(1000, 600, { cap: 2 }).u, 1)).toBe(false);
    expect(crowdedBars(fakeU(1000, 600, { color: "#f00" }).u, 1)).toBe(false);
  });
});

describe("drawErrorBars passes", () => {
  it("draws a crowded column only in the pass under the series, thin and light", () => {
    const f = fakeU(1000);
    drawErrorBars(f.u, f.errs, "#000", 3);
    expect([f.fills, f.strokes]).toEqual([0, 0]);
    const g = fakeU(1000);
    drawErrorBars(g.u, g.errs, "#000", 3, true);
    expect(g.sets).toContain(`globalAlpha=${CROWD_TOTAL}`);
    expect([g.fills, g.strokes]).toEqual([1, 0]); // the column is painted as one band, not stroked bar by bar
  });
  it("draws a sparse column only in the pass over the series, as before", () => {
    const f = fakeU(50);
    drawErrorBars(f.u, f.errs, "#000", 3, true);
    expect([f.fills, f.strokes]).toEqual([0, 0]);
    const g = fakeU(50);
    drawErrorBars(g.u, g.errs, "#000", 3);
    expect(g.sets.filter((x) => x.startsWith("lineWidth")).pop()).toBe("lineWidth=1");
    expect([g.fills, g.strokes]).toEqual([0, 50]);
  });
});
