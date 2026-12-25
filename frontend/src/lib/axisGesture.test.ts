import { describe, expect, it } from "vitest";

import { keyIntent, panPx, rangeFromPx, stretchPx, wheelIntent, ZOOM_STEP, zoneAt, zoomPx, type AxisDomain, type PxSpan } from "./axisGesture";
import { breakBackward, breakForward, type AxisBreak } from "./axisBreaks";
import { probBackward, probForward } from "./axisScales";

const LEN = 400;

interface Scale {
  fwd: (v: number) => number;
  bwd: (c: number) => number;
}
const linear: Scale = { fwd: (v) => v, bwd: (c) => c };
const log: Scale = { fwd: Math.log10, bwd: (c) => 10 ** c };
const reciprocal: Scale = { fwd: (v) => (v > 0 ? 1 / v : NaN), bwd: (c) => (c > 0 ? 1 / c : NaN) };
const prob: Scale = { fwd: (v) => probForward(v, "percent"), bwd: (c) => probBackward(c, "percent") };

/** uPlot's pixel -> value on an axis: `flip` = pixel 0 is the max end (a vertical or a reversed axis, not both). */
const toValue = (s: Scale, [min, max]: [number, number], flip = false) => (px: number) => {
  const t = flip ? 1 - px / LEN : px / LEN;
  return s.bwd(s.fwd(min) + t * (s.fwd(max) - s.fwd(min)));
};
const apply = (s: Scale, lim: [number, number], px: PxSpan, domain: AxisDomain = "any", keep?: "start" | "end", flip = false) =>
  rangeFromPx(toValue(s, lim, flip), px, LEN, lim, domain, keep);
const close = (got: [number, number] | null, want: [number, number]) => {
  expect(got).not.toBeNull();
  got!.forEach((v, i) => expect(Math.abs(v - want[i]) / Math.max(1e-12, Math.abs(want[i]), 1)).toBeLessThan(1e-9));
};

describe("pan", () => {
  it("linear: the values follow the pointer", () => close(apply(linear, [0, 100], panPx(LEN, 40)), [-10, 90]));
  it("vertical and reversed axes: pixel 0 is the max end, so the shift turns over", () => close(apply(linear, [0, 100], panPx(LEN, 40), "any", undefined, true), [10, 110]));
  it("log pans by decades and never reaches zero", () => {
    close(apply(log, [1, 1000], panPx(LEN, -LEN / 3), "positive"), [10, 10000]);
    close(apply(log, [1, 1000], panPx(LEN, LEN), "positive"), [0.001, 1]);
  });
  it("reciprocal pans evenly in 1/x and stops at the pole", () => {
    // 1/x runs 1 -> 0.1 left to right; a quarter left shift moves both by 0.225 of it.
    close(apply(reciprocal, [1, 10], panPx(LEN, LEN / 4), "positive"), [1 / 1.225, 1 / 0.325]);
    expect(apply(reciprocal, [1, 10], panPx(LEN, -LEN / 4), "positive")).toBeNull(); // past 1/x = 0
  });
  it("probability pans in quantile space and stays inside (0, 100)", () => {
    const got = apply(prob, [1, 99], panPx(LEN, -40), "percent")!;
    expect(probForward(got[1], "percent") - probForward(got[0], "percent")).toBeCloseTo(probForward(99, "percent") - probForward(1, "percent"), 9);
    expect(got[0]).toBeGreaterThan(1);
    expect(apply(prob, [1, 99], panPx(LEN, -LEN * 20), "percent")).toBeNull();
  });
  it("a date axis pans by time", () => {
    const day = 86400, t0 = Date.UTC(2026, 0, 1) / 1000;
    close(apply(linear, [t0, t0 + 4 * day], panPx(LEN, -100)), [t0 + day, t0 + 5 * day]);
  });
  it("a broken axis keeps its on-screen length across the gap", () => {
    const breaks: AxisBreak[] = [[20, 80]];
    const broken: Scale = { fwd: (v) => breakForward(v, breaks, 1), bwd: (c) => breakBackward(c, breaks, 1) };
    const got = apply(broken, [0, 100], panPx(LEN, -40))!;
    expect(broken.fwd(got[0]) - broken.fwd(0)).toBeCloseTo((broken.fwd(100) - broken.fwd(0)) / 10, 9);
    expect(broken.fwd(got[1]) - broken.fwd(got[0])).toBeCloseTo(broken.fwd(100) - broken.fwd(0), 9);
  });
});

describe("zoom about the cursor", () => {
  it.each([["linear", linear, [0, 100]], ["log", log, [1, 1000]], ["reciprocal", reciprocal, [1, 10]], ["probability", prob, [1, 99]]] as [string, Scale, [number, number]][])(
    "%s keeps the value under the cursor where it was",
    (_name, s, lim) => {
      const got = apply(s, lim, zoomPx(LEN, 100, 1 / ZOOM_STEP), "positive")!;
      expect(toValue(s, got)(100) / toValue(s, lim)(100)).toBeCloseTo(1, 9);
      expect(got[0]).toBeGreaterThan(lim[0]);
      expect(got[1]).toBeLessThan(lim[1]);
    },
  );
  it("refuses a range too narrow to tick, or blown past a double", () => {
    expect(apply(linear, [1e9, 1e9 + 1], zoomPx(LEN, 200, 1e-12))).toBeNull();
    expect(apply(log, [1, 10], zoomPx(LEN, 0, 1e6), "positive")).toBeNull();
  });
});

describe("stretch an end", () => {
  it("moves only that end; the grabbed value follows the pointer", () => {
    const got = apply(linear, [0.1, 100.3], stretchPx(LEN, 360, 300, "end"), "any", "start")!;
    expect(got[0]).toBe(0.1); // exactly, not a pixel round trip
    expect(toValue(linear, got)(300)).toBeCloseTo(toValue(linear, [0.1, 100.3])(360), 9);
    const low = apply(linear, [0.1, 100.3], stretchPx(LEN, 20, 60, "start"), "any", "end")!;
    expect(low[1]).toBe(100.3);
    expect(toValue(linear, low)(60)).toBeCloseTo(toValue(linear, [0.1, 100.3])(20), 9);
  });
  it("on a vertical axis the pixel-0 end is the max", () => {
    const got = apply(linear, [0, 100], stretchPx(LEN, 40, 80, "start"), "any", "end", true)!;
    expect(got[0]).toBe(0);
    expect(got[1]).toBeGreaterThan(100);
  });
  it("on a log axis the other end stays and the range grows in decades", () => {
    const got = apply(log, [1, 1000], stretchPx(LEN, 400, 200, "end"), "positive", "start")!;
    close(got, [1, 1e6]);
  });
  it("dragged onto or past the fixed end it is held short, never flipped", () => {
    for (const to of [0, -500]) {
      const [p0, p1] = stretchPx(LEN, 360, to, "end");
      expect(p0).toBe(0);
      expect(p1).toBeGreaterThan(LEN);
      expect(Number.isFinite(p1)).toBe(true);
    }
  });
});

describe("intents", () => {
  const wheel = (o: object) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, ...o });
  it("zones are thirds", () => expect([zoneAt(10, 90), zoneAt(45, 90), zoneAt(80, 90)]).toEqual(["start", "pan", "end"]));
  it("a mouse notch is one step, a small touchpad delta a fraction of one", () => {
    expect(wheelIntent(wheel({ deltaY: -100 }), true)).toEqual({ kind: "zoom", factor: 1 / ZOOM_STEP });
    expect(wheelIntent(wheel({ deltaY: 10 }), false)).toEqual({ kind: "zoom", factor: ZOOM_STEP ** 0.2 });
    expect(wheelIntent(wheel({ deltaY: -50 }), true)).toEqual({ kind: "zoom", factor: 1 / ZOOM_STEP }); // a notch at 200 % scaling
    expect(wheelIntent(wheel({ deltaY: -3, deltaMode: 1 }), true)).toEqual({ kind: "zoom", factor: 1 / ZOOM_STEP });
  });
  it("pinch (ctrl + small delta) zooms faster", () => expect(wheelIntent(wheel({ deltaY: -5, ctrlKey: true }), true)).toEqual({ kind: "zoom", factor: ZOOM_STEP ** -0.2 }));
  it("sideways swipe pans a horizontal axis only; shift+wheel pans either", () => {
    expect(wheelIntent(wheel({ deltaX: 30, deltaY: 2 }), true)).toEqual({ kind: "pan", delta: -30 });
    expect(wheelIntent(wheel({ deltaX: 30, deltaY: 2 }), false)).toBeNull();
    expect(wheelIntent(wheel({ deltaY: 100, shiftKey: true }), false)).toEqual({ kind: "pan", delta: -100 });
  });
  it("arrows move toward that side of the screen", () => {
    close(apply(linear, [0, 100], keyIntent("ArrowRight", true, LEN) as PxSpan), [10, 110]);
    close(apply(linear, [0, 100], keyIntent("ArrowUp", false, LEN) as PxSpan, "any", undefined, true), [10, 110]);
    expect(keyIntent("Home", true, LEN)).toBe("auto");
    expect(keyIntent("a", true, LEN)).toBeNull();
  });
});
