// The thinning rule on SCREEN for a facet cell and for the magnifier inset (export twins:
// `tests/test_label_step_panels.py`). A facet cell is its own canvas drawn by the same painter, so a crowded cell says
// "1 in k labels shown" in its own caption and a roomy one does not; the inset paints the run of VISIBLE categories as
// its own plot (`insetDraw` / `sliceCategories`), so its step and its first label come from those categories alone.
import { describe, expect, it } from "vitest";

import type { AxisSlot } from "../../lib/groupAxis";
import type { BoxStat } from "../../lib/statstage";
import { insetDraw, statInsetDomain } from "./statInsetDomain";
import { draw, type StatDrawData } from "./statRender";

const box = (label: string): BoxStat => ({ label, q1: 1, median: 2, q3: 3, whislo: 0, whishi: 4, fliers: [], mean: 2, sem: 0.1, ci_lo: 1, ci_hi: 3, n: 5 }) as never;
const slot = (label: string, group: number): AxisSlot => ({ label, group, n: 5, nonFinite: 0, excluded: 0, absent: false });
const turned = { labelRotation: 90, labelWrap: false };

function boxes(n: number): StatDrawData {
  const names = Array.from({ length: n }, (_, i) => `g${i}`);
  return { mode: "box", valueLabel: "v", groupLabel: "grp", boxes: names.map(box), slots: names.map(slot), marks: turned, showN: false } as never;
}

function texts(d: StatDrawData, w: number, h = 300): string[] {
  const out: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "fillText") return (t: string) => out.push(t);
      return () => ({ width: 10 });
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: w, clientHeight: h } as HTMLElement, d);
  return out;
}
const cats = (ts: string[]) => ts.filter((t) => /^g\d+$/.test(t));

describe("facet cells on screen", () => {
  it("a crowded cell hides labels and says so in its own caption; a roomy cell shows all and says nothing", () => {
    const crowded = texts(boxes(40), 260);
    expect(cats(crowded).length).toBeGreaterThan(0);
    expect(cats(crowded).length).toBeLessThan(40);
    expect(crowded.some((t) => /^grp · 1 in \d+ labels shown$/.test(t))).toBe(true);
    const roomy = texts(boxes(3), 260);
    expect(cats(roomy)).toEqual(["g0", "g1", "g2"]);
    expect(roomy).toContain("grp");
  });
});

describe("the magnifier inset on screen", () => {
  const d = boxes(30);
  const domainX = statInsetDomain(d)!.x;
  it("draws every label of three visible categories, counted from the first visible one", () => {
    const cut = insetDraw(d, { x: [5.5, 8.5], y: [0, 5] }, domainX); // slots 6..8 = g5, g6, g7
    expect(cats(texts(cut, 260))).toEqual(["g5", "g6", "g7"]);
    const edge = insetDraw(d, { x: [25.5, 29.5] , y: [0, 5] }, domainX); // g25..g28
    const shown = cats(texts(edge, 160));
    expect(shown[0]).toBe("g25"); // the first visible label always shows, whatever its index
  });
  it("a plot with few categories is unchanged by the rule", () => {
    expect(cats(texts(boxes(4), 600))).toEqual(["g0", "g1", "g2", "g3"]);
    expect(texts(boxes(4), 600)).toContain("grp");
  });
});
