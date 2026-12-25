// The band-scale rule of a framed multi-panel page, pinned to the export's by the shared wire fixture
// (tests/fixtures/wire/panel_band_scale.json; tests/test_figure_page_bands.py reads the same cases).
// Hand-worked, k = 1.75 (screen): a band of b px shrinks to b * s ** 1.75, so 80 px in a 55 px gap fits at
// s = 0.8 (0.677 * 80 = 54) and not at 0.85 (0.752 * 80 = 60). At the floor 0.65 the same band is 37.7 px: a 35 px
// gap holds it only without its tick labels (40 % title share: 15.1 px), a 10 px gap not even that, so the title
// goes too. A title of n characters at p px is n * 0.58 * p px long. Markers: sqrt(w * h) / 288 px, clamped to
// [0.5, 1]. The "stage" layout is the screen's real `framedRects` (the formula `placeFramedPanels` places by).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { setTitleMeasurer } from "./axisTitleFit";
import { framedRects } from "./framedLayout";
import {
  BAND_FLOOR,
  bandRatio,
  SCREEN_K,
  DROP_LINES,
  DROP_TICKS,
  DROP_TITLE,
  ellipsize,
  framedBandPlan,
  markerScale,
  panelBandInfo,
  scaledAxis,
  scaledOuts,
  scalePanelAxes,
  type BandFrame,
  type RectsAt,
} from "./panelBandScale";

interface FxFrame { inset: boolean; out: number[]; xTick: number; yTick: number; xTitleLen: number; yTitleLen: number; xTitlePx: number; yTitlePx: number; xLines?: number; yLines?: number; xTickPx?: number; yTickPx?: number }
interface FxCase {
  name: string;
  k: number;
  clip: boolean;
  layout: { kind: "fixed"; rects: number[][] } | { kind: "stage"; stage: number[]; aspect: number; norm: number[][] };
  frames: FxFrame[];
  plan: { scale: number; xDrop: number[]; yDrop: number[]; xChars: (number | null)[]; yChars: (number | null)[]; xFit?: number[] } | null;
}
interface Fx { floor: number; cases: FxCase[]; markers: { w: number; h: number; scale: number }[]; markerTol: number }
const FX: Fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/panel_band_scale.json"), "utf-8"));

const frame = (f: FxFrame): BandFrame => ({
  inset: f.inset,
  out: { l: f.out[0], t: f.out[1], r: f.out[2], b: f.out[3] },
  xTick: f.xTick,
  yTick: f.yTick,
  xTitleLen: f.xTitleLen,
  yTitleLen: f.yTitleLen,
  xTitlePx: f.xTitlePx,
  xTickPx: f.xTickPx,
  yTickPx: f.yTickPx,
  yTitlePx: f.yTitlePx,
  xLines: f.xLines ?? 1,
  yLines: f.yLines ?? 1,
});

const rectsAt = (c: FxCase): RectsAt => {
  const L = c.layout;
  if (L.kind === "fixed") return () => L.rects.map(([left, top, width, height]) => ({ left, top, width, height }));
  const panels = L.norm.map(([left, top, width, height], i) => ({ frameRect: { left, top, width, height }, layoutAspect: L.aspect, inset: c.frames[i].inset }));
  return (out) => framedRects(L.stage[0], L.stage[1], panels as never[], "frames", null, out)?.rects ?? null;
};

afterEach(() => setTitleMeasurer(undefined));

describe("panel band scale: the shared wire cases", () => {
  it("floor matches the fixture", () => expect(BAND_FLOOR).toBe(FX.floor));
  for (const c of FX.cases) {
    it(c.name.slice(0, 80), () => {
      const plan = framedBandPlan(c.frames.map(frame), rectsAt(c), c.k, c.clip);
      if (c.plan === null) return expect(plan).toBeNull();
      expect(plan).not.toBeNull();
      expect(plan!.scale).toBeCloseTo(c.plan.scale, 9);
      expect(plan!.xDrop).toEqual(c.plan.xDrop);
      expect(plan!.yDrop).toEqual(c.plan.yDrop);
      expect(plan!.xChars).toEqual(c.plan.xChars);
      expect(plan!.yChars).toEqual(c.plan.yChars);
      expect(plan!.xFit).toEqual(c.plan.xFit);
    });
  }
  for (const c of FX.markers) {
    it(`marker ${c.w}x${c.h}`, () => expect(Math.abs(markerScale(c.w, c.h) - c.scale)).toBeLessThanOrEqual(FX.markerTol));
  }
});

describe("the real fig_CCCVerror page at 2200 x 1400", () => {
  const c = FX.cases.find((x) => x.name.includes("fig_CCCVerror"))!;
  const frames = c.frames.map(frame);
  it("keeps the tick labels, at the largest step whose layout fits (brute force, not the search)", () => {
    const plan = framedBandPlan(frames, rectsAt(c), c.k, c.clip)!;
    expect(plan.xDrop.concat(plan.yDrop).every((v) => v === 0)).toBe(true);
    const tiled = frames.map((_, i) => i).filter((i) => !frames[i].inset);
    const zero = frames.map(() => 0);
    const fits = (s: number): boolean => {
      const out = scaledOuts(frames, s, zero, zero, c.k);
      const r = rectsAt(c)(out, s)!;
      for (const i of tiled) {
        for (const j of tiled) {
          if (i === j) continue;
          const a = r[i];
          const b = r[j];
          const column = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 0;
          if (column && b.top >= a.top + a.height - 1 && b.top - (a.top + a.height) + 0.5 < out[i].b) return false;
          const row = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 0;
          if (row && b.left >= a.left + a.width - 1 && b.left - (a.left + a.width) + 0.5 < out[j].l + out[i].r) return false;
        }
      }
      return true;
    };
    const best = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65].find(fits)!;
    expect(plan.scale).toBeCloseTo(best, 9);
  });
});

describe("the drop order and the title limit", () => {
  const one = (name: string) => FX.cases.find((x) => x.name.startsWith(name))!;
  it("drops tick labels first, then the title, only when the floor still fails", () => {
    const ticks = framedBandPlan(one("a gap that fits only without").frames.map(frame), rectsAt(one("a gap that fits only without")), 1.75, false)!;
    expect(ticks.xDrop).toEqual([DROP_TICKS, 0]);
    const both = framedBandPlan(one("a gap that fits neither").frames.map(frame), rectsAt(one("a gap that fits neither")), 1.75, false)!;
    expect(both.xDrop).toEqual([DROP_TICKS | DROP_TITLE, 0]);
  });
  it("shortens a title longer than its space with an ellipsis, or drops it under 6 characters", () => {
    const long = framedBandPlan(one("a title longer than").frames.map(frame), rectsAt(one("a title longer than")), 1.75, true)!;
    expect(long.xChars).toEqual([20]);
    expect(ellipsize("State of Power from CCCV test (W)", 20)).toBe("State of Power from…");
    const gone = framedBandPlan(one("a title with under").frames.map(frame), rectsAt(one("a title with under")), 1.75, true)!;
    expect(gone.xDrop).toEqual([DROP_TITLE]);
    expect(gone.xChars).toEqual([null]);
  });
});

describe("scalePanelAxes", () => {
  const opts = () => ({
    axes: [
      { size: 54, gap: 5, labelSize: 30, labelGap: 4, font: "12px mono", labelFont: "600 14px ui", ticks: { size: 6 }, label: "State of Power from CCCV test (W)" },
      { size: 60, gap: 5, labelSize: 30, labelGap: 4, font: "12px mono", labelFont: "600 14px ui", ticks: { size: 6 }, label: "Load" },
    ],
  });
  const none = { drop: 0, chars: null };
  it("leaves a scale-1 page alone (the same object)", () => {
    const o = opts();
    expect(scalePanelAxes(o, 1, none, none)).toBe(o);
    expect(o.axes[0].size).toBe(54);
  });
  it("shrinks bands faster than fonts", () => {
    const o = scalePanelAxes(opts(), 0.8, none, none);
    expect(o.axes[0].font).toBe("10px mono") // whole px: uPlot reads a font size from `(\d+)px`;
    expect(o.axes[0].labelFont).toBe("600 11px ui");
    expect(o.axes[0].size).toBe(Math.round(54 * 0.8 ** 1.75));
  });
  it("drops tick labels (title kept), a title (ticks kept), or shortens it", () => {
    const ticks = scalePanelAxes(opts(), 0.65, { drop: DROP_TICKS, chars: null }, none).axes;
    expect(ticks[0].label).toBe("State of Power from CCCV test (W)");
    expect((ticks[0] as unknown as { values: (u: unknown, s: number[]) => string[] }).values(null, [1, 2])).toEqual(["", ""]);
    const title = scalePanelAxes(opts(), 0.65, { drop: DROP_TITLE, chars: null }, none).axes;
    expect(title[0].label).toBeUndefined();
    expect(title[0].labelSize).toBe(0);
    expect((title[0] as unknown as { values?: unknown }).values).toBeUndefined(); // the numbers stay
    const clipped = scalePanelAxes(opts(), 1, { drop: 0, chars: 12 }, none).axes;
    expect(clipped[0].label).toBe("State of Po…");
    expect(clipped[0].font).toBe("12px mono"); // scale 1: only the title changes
  });
  it("panelBandInfo reads the tick share and the titles' length and size", () => {
    setTitleMeasurer(null); // jsdom has a real canvas now: this case pins the no-canvas fallback (the measured one is `panelTitleMeasure.test.ts`)
    const info = panelBandInfo({ axes: [{ size: 54, labelSize: 30, label: "Time", labelFont: "600 14px ui" }, { size: 60, labelSize: 30, label: "Load", labelFont: "600 14px ui" }] });
    expect(info.xTick).toBeCloseTo(54 / 84, 9);
    expect(info.yTitleLen).toBeCloseTo(4 * 0.58 * 14, 9);
    expect(info.xTitlePx).toBe(14);
    expect([info.xLines, info.yLines]).toEqual([1, 1]);
  });
  it("panelBandInfo counts a wrapped title's lines (the one uPlot draws plus the extra lines the fitter keeps)", () => {
    const info = panelBandInfo({ axes: [{ size: 24, labelSize: 57, label: "a", labelFont: "11px ui", _qzLines: ["b", "c"] }, { size: 40, labelSize: 40, label: "y", labelFont: "11px ui", _qzLines: ["z"] }] });
    expect([info.xLines, info.yLines]).toEqual([3, 2]);
  });
  it("the lines past a title's first are text: they shrink by s, not by the band ratio (and a 1-line band is unchanged)", () => {
    const f = (xLines: number): BandFrame => ({ inset: false, out: { l: 0, t: 0, r: 0, b: 82 }, xTick: 24 / 82, yTick: 1, xTitleLen: 0, yTitleLen: 0, xTitlePx: 11, yTitlePx: 14, xLines, yLines: 1 });
    const s = 0.7;
    const r = bandRatio(s);
    const one = scaledOuts([f(1)], s, [0], [0], SCREEN_K)[0].b;
    const three = scaledOuts([f(3)], s, [0], [0], SCREEN_K)[0].b;
    expect(one).toBeCloseTo(82 * r, 9);
    expect(three).toBeCloseTo((82 - 27.5) * r + 27.5 * s, 9);
    expect(three).toBeGreaterThan(one);
    expect(scaledOuts([f(3)], 1, [0], [0], SCREEN_K)[0].b).toBeCloseTo(82, 9); // at scale 1 nothing moves
    expect(scaledOuts([f(3)], s, [0], [DROP_TITLE], SCREEN_K)[0].b).toBeCloseTo(three, 9); // a y drop leaves the x band alone
    const wrapped = scaledAxis({ size: 24, labelSize: 57.5, labelFont: "11px ui", label: "a", _qzLines: ["b", "c"] } as never, s, 0, null, SCREEN_K, true) as { labelSize: number };
    expect(wrapped.labelSize).toBe(Math.round((57.5 - 27.5) * r + 27.5 * s)); // the axis takes the room the plan reserved
    expect(scaledOuts([f(3)], s, [DROP_TITLE], [0], SCREEN_K)[0].b).toBeCloseTo((24 / 82) * 82 * r, 9); // a dropped title takes nothing
  });
});

describe("a wrapped title kept to ONE line (DROP_LINES)", () => {
  const wrapped = { size: 24, labelSize: 57.5, labelFont: "11px ui", label: "State of", _qzFull: "State of Power from 1C HPPC test (W)", _qzLines: ["Power from", "test (W)"] };
  it("takes one line's band, ellipsizes the WHOLE title and clears the extra lines", () => {
    const a = scaledAxis(wrapped as never, 0.65, DROP_TICKS | DROP_LINES, 12, SCREEN_K, true) as typeof wrapped;
    expect(a.label).toBe("State of Po…");
    expect(a._qzLines).toBeUndefined();
    expect(a.labelSize).toBe(Math.round((57.5 - 27.5) * bandRatio(0.65)));
  });
  it("a dropped title draws none of its extra lines either", () => {
    const a = scaledAxis({ ...wrapped } as never, 0.65, DROP_TITLE | DROP_LINES, null, SCREEN_K, true) as typeof wrapped & { label?: string };
    expect(a.label).toBeUndefined();
    expect(a._qzLines).toBeUndefined();
  });
});

describe("a scaled bottom band keeps the room of its own tick numbers", () => {
  it("is at least tick + gap + text height + 3 px, so the title under it does not touch", () => {
    const a = { size: 20, gap: 5, font: "10px mono", ticks: { size: 10 }, labelSize: 26, label: "H (mT)" };
    const x = scaledAxis(a, 0.7, 0, null, undefined, true);
    expect(x.size).toBeGreaterThanOrEqual(Math.round(10 * 0.7) + Math.round(5 * 0.7) + 7 + 3);
    expect(scaledAxis(a, 0.7, 0).size).toBeLessThan(x.size as number);
  });
});
