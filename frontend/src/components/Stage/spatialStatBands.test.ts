// A statistics panel of a framed page keeps the SAME band rule as a plot panel (item: stat outsets were fixed px while the
// plan shrank every other panel's bands): its outsets at band scale s are what the plan's frame says (`bandK`), the layout
// reserves exactly those, and the canvas draws its margins and text at the same scale, so frame, plan and drawing agree.
import { describe, expect, it, vi } from "vitest";

vi.mock("uplot", () => ({ default: class { static pxRatio = 1 } }));

import type { SpatialPanel } from "../../lib/multipanel";
import { DROP_TITLE, scaledOuts, type BandFrame, type BandPlan } from "../../lib/panelBandScale";
import { placeFramedPanels, STAT_BAND_K, STAT_OUTSETS, statOutsets } from "./spatialFrameFit";
import { plotRect, type StatDrawData } from "./statRender";

const frame = (bandK?: number): BandFrame => ({
  inset: false, out: { ...STAT_OUTSETS }, xTick: 0, yTick: 0, xTitleLen: 0, yTitleLen: 0, xTitlePx: 14, yTitlePx: 14, xLines: 1, yLines: 1,
  ...(bandK !== undefined ? { bandK } : {}),
});

const plan = (scale: number, xDrop = 0, yDrop = 0): BandPlan => ({ scale, xDrop: [xDrop], yDrop: [yDrop], xChars: [null], yChars: [null] });

describe("a stat panel's outsets follow the band plan", () => {
  it("statOutsets is the plan's own scaledOuts for the stat frame, at every step", () => {
    for (const s of [1, 0.9, 0.8, 0.7, 0.65]) {
      const [o] = scaledOuts([frame(STAT_BAND_K)], s, [0], [0], 1.75);
      const mine = statOutsets(plan(s), 0);
      expect(mine.l).toBeCloseTo(o.l, 6);
      expect(mine.r).toBeCloseTo(o.r, 6);
      expect(mine.b).toBeCloseTo(o.b, 6);
      expect(mine.t).toBe(o.t);
    }
    expect(statOutsets(null, 0)).toEqual(STAT_OUTSETS);
  });

  it("a plan that drops its title leaves only the frame line (1 px) at left and bottom; a frame without bandK keeps the screen's exponent", () => {
    const o = statOutsets(plan(0.65, DROP_TITLE, DROP_TITLE), 0);
    expect([o.l, o.b]).toEqual([1, 1]);
    expect(o.t).toBe(STAT_OUTSETS.t);
    expect(scaledOuts([frame()], 0.8, [0], [0], 1.75)[0].l).toBeCloseTo(60 * 0.8 ** 1.75, 6);
  });

  it("placeFramedPanels grows the stat div by those outsets, not the fixed ones", () => {
    const panel = { frameRect: { left: 0.1, top: 0.1, width: 0.8, height: 0.8 }, layoutAspect: 2, stat: { picks: [] } } as unknown as SpatialPanel;
    const div = document.createElement("div");
    for (const p of [null, plan(0.8), plan(0.65), plan(0.65, DROP_TITLE, DROP_TITLE)]) {
      const frames = placeFramedPanels(800, 400, [panel], "frames", null, [div], [undefined], undefined, p)!;
      const o = statOutsets(p, 0);
      expect(Number.parseFloat(div.style.width)).toBeCloseTo(frames[0].width + o.l + o.r, 4);
      expect(Number.parseFloat(div.style.height)).toBeCloseTo(frames[0].height + o.t + o.b, 4);
      expect(frames[0].left - Number.parseFloat(div.style.left)).toBeCloseTo(o.l, 4);
    }
  });
});

describe("plotRect at a band scale", () => {
  const box = { mode: "box", boxes: [], valueLabel: "v", groupLabel: "g" } as unknown as StatDrawData;
  it("is unchanged at scale 1 and shrinks margins and text below it", () => {
    const one = plotRect(400, 300, box);
    const same = plotRect(400, 300, { ...box, bandScale: 1 } as StatDrawData);
    expect(same).toEqual(one);
    const s = plotRect(400, 300, { ...box, bandScale: 0.65 } as StatDrawData);
    expect(s.x).toBeLessThan(one.x * 0.7);
    expect(s.x).toBeGreaterThan(one.x * 0.6);
    expect(s.w).toBeGreaterThan(one.w);
    expect(s.t!.tick).toBeLessThan(one.t!.tick!);
    expect(400 - s.x - s.w).toBeLessThan(400 - one.x - one.w); // the right margin shrank too
  });

  it("a dropped X / Y title and numbers leave no margin on that side", () => {
    const d = plotRect(400, 300, { ...box, bandScale: 0.65, bandDrop: { x: true, y: true } } as StatDrawData);
    expect(d.x).toBe(1);
    expect(d.y + d.h).toBe(299);
  });
});
