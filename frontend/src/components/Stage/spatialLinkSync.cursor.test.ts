// The live groups of an imported page on REAL uPlot instances: the crosshair of a group follows across its panels at the same data X (through
// a link's factor and offset), a panel in no group has none following, and a zoom is carried to a panel only when that panel can draw the range
// (finite, with width, positive on a log axis). The page's one resolver (`applyLinks`) refuses the same ranges.
import { describe, expect, it, vi } from "vitest";

// uPlot reads matchMedia at import and draws through Path2D; jsdom has neither.
vi.hoisted(() => {
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const g = globalThis as unknown as Record<string, unknown>;
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} };
});

import uPlot from "uplot";

import type { SpatialPanel } from "../../lib/multipanel";
import { linkPanelZoom } from "./spatialLinkSync";

const plot = (range: [number, number], log = false) =>
  new uPlot(
    { width: 200, height: 100, scales: { x: { time: false, ...(log ? { distr: 3 } : {}), range: () => range }, y: { range: () => [0, 10] } }, axes: [{ show: false }, { show: false }], series: [{}, {}], cursor: { show: true } },
    [[range[0], range[1]], [1, 2]],
    document.createElement("div"),
  );
const panel = (extra: Partial<SpatialPanel> = {}) => ({ datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 10], xLog: false, yLog: false, row: 0, col: 0, ...extra }) as SpatialPanel;
const tick = () => new Promise((r) => setTimeout(r, 0)); // uPlot commits its scales async
const link = (to: number, factor = 1, offset = 0) => ({ x: { to, factor, offset } });

describe("the crosshair of a group", () => {
  it("follows across the panels of a link at the same data X, through the factor and offset; hides when the pointer leaves", async () => {
    const [a, b] = [plot([0, 10]), plot([10, 30])]; // b = 2 * a + 10
    await tick();
    linkPanelZoom([a, b], [panel(), panel({ xLim: [10, 30], links: link(0, 2, 10) })]);
    a.setCursor({ left: 50, top: 20 }); // a quarter of the way: x = 2.5 on a, 15 on b, a quarter of b's width too
    expect(b.cursor.left).toBeCloseTo(50, 0);
    expect(b.cursor.top).toBeLessThan(0); // the vertical line only: Y is nobody's business
    b.setCursor({ left: 150, top: 20 });
    expect(a.cursor.left).toBeCloseTo(150, 0);
    a.setCursor({ left: -10, top: -10 });
    expect(b.cursor.left).toBeLessThan(0);
  });

  it("a flush stack is one group, a panel outside it has no following crosshair", async () => {
    const [a, b, c] = [plot([0, 10]), plot([0, 10]), plot([0, 10])];
    await tick();
    const stack = [panel({ row: 0 }), panel({ row: 1 }), panel({ col: 1 })];
    linkPanelZoom([a, b, c], stack);
    a.setCursor({ left: 80, top: 20 });
    expect(b.cursor.left).toBeCloseTo(80, 0);
    expect(c.cursor.left == null || c.cursor.left < 0 || c.cursor.left !== 80).toBe(true);
    expect(c.hooks.setCursor ?? []).toHaveLength(0);
  });

  it("hides on a panel whose range does not hold that X (a stack zoomed apart)", async () => {
    const [a, b] = [plot([0, 10]), plot([0, 10])];
    await tick();
    linkPanelZoom([a, b], [panel({ row: 0 }), panel({ row: 1 })]);
    b.scales.x.min = 6; // b is zoomed to 6..10 while a still reads 0..10
    a.setCursor({ left: 40, top: 20 }); // x = 2 on a
    expect(b.cursor.left).toBeLessThan(0);
    a.setCursor({ left: 160, top: 20 }); // x = 8
    expect(b.cursor.left).toBeGreaterThan(0);
  });
});

describe("a zoom carried to a panel that cannot draw it", () => {
  const zoom = (u: uPlot, min: number, max: number) => {
    u.scales.x.min = min;
    u.scales.x.max = max;
    (u.hooks.setScale ?? []).forEach((h) => h?.(u, "x"));
  };

  it("leaves a log panel as it is when the range would reach zero or below, and moves it when it can be drawn", async () => {
    const [a, b] = [plot([1, 100]), plot([1, 100], true)];
    await tick();
    const set = vi.spyOn(b, "setScale");
    linkPanelZoom([a, b], [panel({ xLim: [1, 100] }), panel({ xLim: [1, 100], xLog: true, links: link(0, 1, -5) })]);
    zoom(a, 2, 50); // b would be -3 .. 45
    expect(set).not.toHaveBeenCalled();
    zoom(a, 10, 50); // b is 5 .. 45
    expect(set).toHaveBeenCalledWith("x", { min: 5, max: 45 });
  });

  it("leaves a panel as it is for a negative factor on a log axis, a range that is not finite, and one with no width", async () => {
    const [a, b] = [plot([1, 100]), plot([1, 100], true)];
    await tick();
    const set = vi.spyOn(b, "setScale");
    linkPanelZoom([a, b], [panel({ xLim: [1, 100] }), panel({ xLim: [1, 100], xLog: true, links: link(0, -1, 0) })]);
    zoom(a, 2, 50);
    expect(set).not.toHaveBeenCalled(); // -50 .. -2
    const [c, d] = [plot([1, 100]), plot([1, 100])];
    await tick();
    const set2 = vi.spyOn(d, "setScale");
    linkPanelZoom([c, d], [panel({ xLim: [1, 100] }), panel({ xLim: [1, 100], links: link(0, 1e300, 0) })]);
    zoom(c, 2, 50);
    zoom(c, 5, 5);
    expect(set2).not.toHaveBeenCalledWith("x", expect.objectContaining({ min: NaN }));
    for (const call of set2.mock.calls) {
      const r = call[1] as { min: number; max: number };
      expect(Number.isFinite(r.min) && Number.isFinite(r.max) && r.min < r.max).toBe(true);
    }
  });
});
