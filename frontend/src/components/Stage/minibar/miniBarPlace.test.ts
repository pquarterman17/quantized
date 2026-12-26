// Where a mini-bar may go (GUI redesign 5.3): never over what it edits.

import { describe, expect, it } from "vitest";

import { GAP, placeMiniBar, type Box, type PlaceInput, type Pt } from "./miniBarPlace";

const frame: Box = { x: 60, y: 40, w: 600, h: 400 };
const base: PlaceInput = { stage: { w: 700, h: 500 }, frame, bar: { w: 300, h: 40 }, runs: [], avoid: [], anchor: [360, 240] };
const line = (...pts: Pt[]) => [pts];
const place = (p: Partial<PlaceInput>): Box | null => {
  const at = placeMiniBar({ ...base, ...p });
  return at && { x: at[0], y: at[1], w: (p.bar ?? base.bar).w, h: (p.bar ?? base.bar).h };
};
/** The closest a polyline comes to the box, in either direction: 0 = touches. */
function covers(b: Box, runs: readonly (readonly Pt[])[]): boolean {
  return runs.some((run) => run.some(([x1, y1], i) => {
    if (i === 0) return false;
    const [x0, y0] = run[i - 1]!;
    for (let t = 0; t <= 1; t += 0.001) {
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      const drawn = x >= frame.x && x <= frame.x + frame.w && y >= frame.y && y <= frame.y + frame.h;
      if (drawn && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    }
    return false;
  }));
}
const inside = (b: Box, o: Box) => b.x >= o.x && b.y >= o.y && b.x + b.w <= o.x + o.w && b.y + b.h <= o.y + o.h;

describe("placeMiniBar, a curve", () => {
  const curves: [string, readonly (readonly Pt[])[]][] = [
    ["a rising line", line([60, 440], [660, 40])],
    ["a falling line", line([60, 40], [660, 440])],
    ["a flat line", line([60, 240], [660, 240])],
    ["a tall peak", line([60, 430], [460, 420], [480, 50], [500, 420], [660, 430])],
    ["a segment that leaves far above the plot", line([60, 300], [360, -20000], [660, 300])],
  ];
  it.each(curves)("%s: inside the plot, off the curve, near the click", (_n, runs) => {
    const b = place({ runs })!;
    expect(inside(b, frame)).toBe(true);
    expect(covers(b, runs)).toBe(false);
  });

  it("sits by the click, not in a far corner", () => {
    const runs = line([60, 240], [660, 240]);
    const b = place({ runs, anchor: [500, 240] })!;
    expect(b.x).toBeLessThanOrEqual(500);
    expect(b.x + b.w).toBeGreaterThanOrEqual(500);
    const gap = b.y > 240 ? b.y - 240 : 240 - b.y - b.h;
    expect(gap).toBeGreaterThanOrEqual(GAP);
    expect(gap).toBeLessThan(40);
  });

  it("a plot full of curve: outside the plot area, still in the stage", () => {
    const run: Pt[] = Array.from({ length: 400 }, (_, i) => [60 + i * 1.5, i % 2 ? 40 : 440]);
    const b = place({ runs: [run], stage: { w: 700, h: 520 } })!;
    expect(b.y + b.h <= frame.y || b.y >= frame.y + frame.h).toBe(true);
    expect(inside(b, { x: 0, y: 0, w: 700, h: 520 })).toBe(true);
  });

  it("asked to stay inside, it says so instead (a narrower bar is tried first)", () => {
    const run: Pt[] = Array.from({ length: 400 }, (_, i) => [60 + i * 1.5, i % 2 ? 40 : 440]);
    expect(place({ runs: [run], stage: { w: 700, h: 520 }, insideOnly: true })).toBeNull();
  });

  it("a plot full of curve with no room round it: no bar at all", () => {
    const run: Pt[] = Array.from({ length: 400 }, (_, i) => [60 + i * 1.5, i % 2 ? 40 : 440]);
    expect(place({ runs: [run], stage: { w: 700, h: 460 } })).toBeNull();
  });

  it("keeps clear of the legend and of the curve's bars", () => {
    const legend: Box = { x: 200, y: 180, w: 320, h: 50 };
    const ink: Box[] = [{ x: 100, y: 250, w: 500, h: 190 }];
    const b = place({ runs: line([60, 240], [660, 240]), avoid: [legend], ink })!;
    const over = (o: Box) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y;
    expect(over(legend)).toBe(false);
    expect(over(ink[0]!)).toBe(false);
  });

  it("stays put while it is clear and near, and moves once the curve reaches it", () => {
    const prev: Pt = [220, 260];
    expect(placeMiniBar({ ...base, prev, runs: line([60, 240], [660, 240]) })).toBe(prev);
    const moved = place({ prev, runs: line([60, 280], [660, 280]), anchor: [360, 280] })!;
    expect(covers(moved, line([60, 280], [660, 280]))).toBe(false);
  });

  it("comes along when a zoom takes the curve away from it", () => {
    const prev: Pt = [70, 390];
    const b = place({ prev, runs: line([60, 80], [660, 80]), anchor: [360, 80] })!;
    expect(b.y).toBeLessThan(150);
  });

  it("a gap in the data (no finite point) breaks nothing", () => {
    expect(place({ runs: [[[60, 240], [NaN, NaN], [660, 240]]] })).not.toBeNull();
  });
});

describe("placeMiniBar, an axis", () => {
  it.each(["bottom", "left", "right"] as const)("%s: inside the plot along that axis, so its numbers stay uncovered", (side) => {
    const b = place({ side, runs: line([60, 440], [660, 40]) })!;
    expect(inside(b, frame)).toBe(true);
    if (side === "bottom") expect(b.y + b.h).toBe(frame.y + frame.h - GAP);
    if (side === "left") expect(b.x).toBe(frame.x + GAP);
    if (side === "right") expect(b.x + b.w).toBe(frame.x + frame.w - GAP);
  });

  it("slides along the axis off the legend", () => {
    const legend: Box = { x: 480, y: 380, w: 170, h: 50 };
    const b = place({ side: "bottom", avoid: [legend], anchor: [560, 440] })!;
    expect(b.x + b.w).toBeLessThanOrEqual(legend.x);
  });

  const flat = line([60, 240], [660, 240]);
  const full: Pt[] = Array.from({ length: 400 }, (_, i) => [60 + i * 1.5, i % 2 ? 40 : 440]);
  const underCurve: Pt = [68, 220];

  it("leaves a remembered spot that the curve now runs under, for a free one", () => {
    const b = place({ side: "left", prev: underCurve, runs: flat })!;
    expect(b.x).toBe(frame.x + GAP);
    expect(covers(b, flat)).toBe(false);
  });

  it("keeps the remembered spot when there is no free one", () => {
    expect(placeMiniBar({ ...base, side: "left", prev: underCurve, runs: [full] })).toBe(underCurve);
  });

  it("keeps a remembered spot that covers nothing, so it does not jump about", () => {
    const prev: Pt = [68, 60];
    expect(placeMiniBar({ ...base, side: "left", prev, runs: flat })).toBe(prev);
  });

  it.each([null, underCurve])("takes a free spot further off over a nearer one with a little curve under it (was at %s)", (prev) => {
    const specks: Box[] = [150, 192, 234, 276, 318].map((y) => ({ x: 200, y, w: 1, h: 1 }));
    const b = place({ side: "left", prev, ink: specks })!;
    for (const s of specks) expect(s.y >= b.y && s.y <= b.y + b.h).toBe(false);
  });

  it("a plot smaller than the bar has none", () => {
    expect(place({ side: "left", frame: { x: 40, y: 20, w: 200, h: 150 } })).toBeNull();
    expect(place({ stage: { w: 200, h: 500 } })).toBeNull();
  });
});
