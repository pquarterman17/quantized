import { describe, expect, it } from "vitest";

import { resolveBar, type MapBarLook } from "../../lib/mapLook";
import type { MapPayload } from "../../lib/mapdataFetch";
import { barGeometry, barMargins, barPx } from "./mapBarLayout";
import { onColourBar } from "./mapBarHit";
import { plotRect } from "./mapRender";
import { mapMargins } from "./mapTextLayout";

const W = 900;
const H = 700;
const bar = (b: MapBarLook) => resolveBar(b) as NonNullable<ReturnType<typeof resolveBar>>;
const payload = (b?: MapBarLook): MapPayload => ({
  xAxis: [0, 1, 2], yAxis: [0, 1], zGrid: [[1, 2, 3], [4, 5, 6]], xLabel: "X", xUnit: "mm", yLabel: "Y", yUnit: "s", zLabel: "I", zUnit: "c", zMin: 1, zMax: 6,
  ...(b ? { bar: bar(b) } : {}),
});

describe("margins", () => {
  it("a map with no saved bar has the margins it always had", () => {
    expect(mapMargins(W)).toEqual(mapMargins(W, undefined, H));
    const m = mapMargins(W);
    expect(m.barTitle).toBe(true);
    expect(m.right).toBeGreaterThan(80);
  });

  it("the bar's room goes on the side it is on, and only there", () => {
    const base = mapMargins(W, bar({ side: "right" }), H);
    const left = mapMargins(W, bar({ side: "left" }), H);
    const top = mapMargins(W, bar({ side: "top" }), H);
    const bottom = mapMargins(W, bar({ side: "bottom" }), H);
    expect(left.left).toBeGreaterThan(base.left + 50);
    expect(left.right).toBe(14);
    expect(left.yTitleX).toBeGreaterThan(base.yTitleX + 50);
    expect(top.top).toBeGreaterThan(base.top + 30);
    expect(bottom.bottom).toBeGreaterThan(base.bottom + 30);
    expect(top.right).toBe(14);
    expect(bottom.right).toBe(14);
  });

  it("a hidden bar gives its room back", () => {
    const hidden = mapMargins(W, bar({ show: false }), H);
    expect(hidden.right).toBe(14);
    expect(plotRect(payload({ show: false }), W, H).w).toBeGreaterThan(plotRect(payload(), W, H).w);
  });

  it("a larger text size and a thicker bar take more room", () => {
    expect(mapMargins(W, bar({ size: 30 }), H).right).toBeGreaterThan(mapMargins(W, bar({}), H).right);
    expect(mapMargins(W, bar({ width: 20 }), H).right).toBeGreaterThan(mapMargins(W, bar({ width: 5 }), H).right);
  });

  it("a narrow window drops the title before the numbers", () => {
    const m = barMargins(300, 300, bar({ side: "right", size: 20 }), { ...mapMargins(300), t: mapMargins(300).t });
    expect(m.barTitle).toBe(false);
  });
});

describe("geometry", () => {
  for (const side of ["right", "left", "top", "bottom"] as const) {
    it(`the ${side} bar and its numbers stay on the canvas, off the plot`, () => {
      const p = payload({ side, length: 80 });
      const rect = plotRect(p, W, H);
      const m = mapMargins(W, p.bar, H);
      const g = barGeometry(rect, m, p.bar!, W, H, m.t);
      expect(g.x).toBeGreaterThanOrEqual(0);
      expect(g.y).toBeGreaterThanOrEqual(0);
      expect(g.x + g.w).toBeLessThanOrEqual(W);
      expect(g.y + g.h).toBeLessThanOrEqual(H);
      const clear = { right: g.x >= rect.x + rect.w, left: g.x + g.w <= rect.x, top: g.y + g.h <= rect.y, bottom: g.y >= rect.y + rect.h }[side];
      expect(clear).toBe(true);
      expect(g.vertical ? g.h : g.w).toBeCloseTo(0.8 * (g.vertical ? rect.h : rect.w), 9);
    });
  }

  it("the thickness is a share of the length", () => {
    expect(barPx(bar({ width: 10 }), mapMargins(W).t, W, H).thick).toBe(2 * barPx(bar({ width: 5 }), mapMargins(W).t, W, H).thick);
  });
});

describe("a double-click on the bar", () => {
  const w = 900;
  const h = 700;
  it("hits the legacy bar and its numbers, not the plot", () => {
    const p = payload();
    const rect = plotRect(p, w, h);
    const m = mapMargins(w);
    const x = w - m.right + 16 + 7;
    expect(onColourBar(p, w, h, x, rect.y + rect.h / 2)).toBe(true);
    expect(onColourBar(p, w, h, rect.x + rect.w / 2, rect.y + rect.h / 2)).toBe(false);
  });
  for (const side of ["right", "left", "top", "bottom"] as const) {
    it(`follows the bar to the ${side}`, () => {
      const p = payload({ side });
      const rect = plotRect(p, w, h);
      const m = mapMargins(w, p.bar, h);
      const g = barGeometry(rect, m, p.bar!, w, h, m.t);
      expect(onColourBar(p, w, h, g.x + g.w / 2, g.y + g.h / 2)).toBe(true);
      expect(onColourBar(p, w, h, rect.x + rect.w / 2, rect.y + rect.h / 2)).toBe(false);
    });
  }
  it("a hidden bar is not there to hit", () => {
    const p = payload({ show: false });
    expect(onColourBar(p, w, h, w - 40, h / 2)).toBe(false);
  });
});
