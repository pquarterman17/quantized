// The band-scale rule of a framed multi-panel page, pinned to the export's by the shared wire fixture
// (tests/fixtures/wire/panel_band_scale.json; tests/test_figure_page_bands.py reads the same cases).
// Hand-worked, k = 1.5 (screen): a 50 px band (30 tick + 20 title) in a 40 px gap fits at
// (40/50) ** (1/1.5) = 0.8618; k = 1 (export) fits at 0.8. Below the floor 0.65 the tick labels go first
// (level 1), then the title (level 2). Markers: sqrt(w * h) / 288 px, clamped to [0.5, 1].
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  BAND_FLOOR,
  framedBandPlan,
  markerScale,
  pairPlan,
  panelBandInfo,
  scalePanelAxes,
  type BandFrame,
} from "./panelBandScale";

interface Fx {
  floor: number;
  pairs: { name: string; k: number; gap: number; tick: number; title: number; scale: number; level: number }[];
  pairTol: number;
  pages: { name: string; k: number; frames: { rect: number[]; inset: boolean; out: number[]; xTick: number; yTick: number; yTitleLen: number; xTitleLen: number }[]; plan: { scale: number; xLevel: number[]; yLevel: number[] } | null }[];
  markers: { w: number; h: number; scale: number }[];
  markerTol: number;
}
const FX: Fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/panel_band_scale.json"), "utf-8"));

const frame = (f: Fx["pages"][number]["frames"][number]): BandFrame => ({
  rect: { left: f.rect[0], top: f.rect[1], width: f.rect[2], height: f.rect[3] },
  inset: f.inset,
  out: { l: f.out[0], t: f.out[1], r: f.out[2], b: f.out[3] },
  xTick: f.xTick,
  yTick: f.yTick,
  yTitleLen: f.yTitleLen,
  xTitleLen: f.xTitleLen,
});

describe("panel band scale: the shared wire cases", () => {
  it("floor matches the fixture", () => expect(BAND_FLOOR).toBe(FX.floor));
  for (const c of FX.pairs) {
    it(`pair: ${c.name}`, () => {
      const p = pairPlan(c.gap, c.tick, c.title, c.k);
      expect(Math.abs(p.scale - c.scale)).toBeLessThanOrEqual(FX.pairTol);
      expect(p.level).toBe(c.level);
    });
  }
  for (const c of FX.pages) {
    it(`page: ${c.name}`, () => {
      const plan = framedBandPlan(c.frames.map(frame), c.k);
      if (c.plan === null) return expect(plan).toBeNull();
      expect(plan).not.toBeNull();
      expect(plan!.scale).toBeCloseTo(c.plan.scale, 9);
      expect(plan!.xLevel).toEqual(c.plan.xLevel);
      expect(plan!.yLevel).toEqual(c.plan.yLevel);
    });
  }
  for (const c of FX.markers) {
    it(`marker ${c.w}x${c.h}`, () => expect(Math.abs(markerScale(c.w, c.h) - c.scale)).toBeLessThanOrEqual(FX.markerTol));
  }
});

describe("scalePanelAxes", () => {
  const opts = () => ({
    axes: [
      { size: 54, gap: 5, labelSize: 30, labelGap: 4, font: "12px mono", labelFont: "600 14px ui", ticks: { size: 6 }, label: "Time" },
      { size: 60, gap: 5, labelSize: 30, labelGap: 4, font: "12px mono", labelFont: "600 14px ui", ticks: { size: 6 }, label: "Load" },
    ],
  });
  it("leaves a scale-1 page alone (the same object)", () => {
    const o = opts();
    expect(scalePanelAxes(o, 1, 0, 0)).toBe(o);
    expect(o.axes[0].size).toBe(54);
  });
  it("shrinks bands faster than fonts", () => {
    const o = scalePanelAxes(opts(), 0.8, 0, 0);
    expect(o.axes[0].font).toBe("9.6px mono");
    expect(o.axes[0].labelFont).toBe("600 11.2px ui");
    expect(o.axes[0].size).toBe(Math.round(54 * 0.8 ** 1.5));
  });
  it("level 1 blanks the tick labels, level 2 the title as well", () => {
    const one = scalePanelAxes(opts(), 0.65, 1, 0).axes;
    expect(one[0].label).toBe("Time");
    const vals = (one[0] as unknown as { values: (u: unknown, s: number[]) => string[] }).values(null, [1, 2]);
    expect(vals).toEqual(["", ""]);
    expect(one[1].label).toBe("Load");
    const two = scalePanelAxes(opts(), 0.65, 2, 2).axes;
    expect(two[0].label).toBeUndefined();
    expect(two[1].label).toBeUndefined();
    expect(two[0].labelSize).toBe(0);
  });
  it("panelBandInfo reads the tick share and the y title length", () => {
    const info = panelBandInfo({ axes: [{ size: 54, labelSize: 30 }, { size: 60, labelSize: 30, label: "Load", labelFont: "600 14px ui" }] });
    expect(info.xTick).toBeCloseTo(54 / 84, 9);
    expect(info.yTitleLen).toBeCloseTo(4 * 0.58 * 14, 9);
  });
});
