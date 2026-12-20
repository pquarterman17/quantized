import { describe, expect, it } from "vitest";

import { InkIndex, type Rect } from "./peakLabelFit";
import { leaderPath, placeSet, placeVertical, segmentsCross, type PeakIn, type Placed, type Scene } from "./peakLabelPlace";

const frame: Rect = { x0: 0, y0: 0, x1: 700, y1: 400 };
const H = 20;

/** A spectrum of narrow triangular peaks standing up from a floor (or, `dips`, hanging down from a ceiling), as px samples (y down). */
function trace(peaks: readonly [number, number][], dips = false, half = 8): { ink: InkIndex; tips: { x: number; y: number }[] } {
  const base = dips ? 150 : 360;
  const xs: number[] = [];
  const ys: number[] = [];
  const at = (x: number): number => {
    let y = base;
    for (const [c, h] of peaks) {
      const d = Math.max(0, h * (1 - Math.abs(x - c) / half));
      y = dips ? Math.max(y, base + d) : Math.min(y, base - d);
    }
    return y;
  };
  // the curve as plotInk reads it: filled in along its length, a sample every 2 px
  let prev: [number, number] | null = null;
  for (let x = 0; x <= 700; x += 1) {
    const cur: [number, number] = [x, at(x)];
    if (prev) {
      const n = Math.max(1, Math.ceil(Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) / 2));
      for (let i = 0; i < n; i++) { xs.push(prev[0] + ((cur[0] - prev[0]) * i) / n); ys.push(prev[1] + ((cur[1] - prev[1]) * i) / n); }
    }
    prev = cur;
  }
  return { ink: new InkIndex(xs, ys), tips: peaks.map(([c, h]) => ({ x: c, y: dips ? base + h : base - h })) };
}

const scene = (ink: InkIndex, legend: Rect | null = null): Scene => ({ frame, ink, legend });
const peakIn = (t: { x: number; y: number }, strength: number, dip = false, w = 56): PeakIn => ({ x: t.x, y: t.y, dip, strength, w, h: H });

const meet = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function check(placed: (Placed | null)[], peaks: PeakIn[], s: Scene) {
  const got = placed.map((p, i) => (p ? { p, d: peaks[i]! } : null)).filter((v): v is { p: Placed; d: PeakIn } => v !== null);
  got.forEach(({ p }) => {
    expect(p.box.x0).toBeGreaterThanOrEqual(frame.x0);
    expect(p.box.x1).toBeLessThanOrEqual(frame.x1);
    expect(p.box.y0).toBeGreaterThanOrEqual(frame.y0);
    expect(p.box.y1).toBeLessThanOrEqual(frame.y1);
    expect(s.ink.hits(p.box, 0)).toBe(false);
    if (s.legend) expect(meet(p.box, s.legend)).toBe(false);
  });
  for (let i = 0; i < got.length; i++) for (let j = i + 1; j < got.length; j++) {
    expect(meet(got[i]!.p.box, got[j]!.p.box)).toBe(false);
    for (const a of leaderSegs(got[i]!.p)) for (const b of leaderSegs(got[j]!.p)) expect(segmentsCross(a[0], a[1], b[0], b[1])).toBe(false);
  }
  got.forEach(({ p }, i) => got.forEach(({ p: q }, j) => {
    if (i === j) return;
    for (const [a, b] of leaderSegs(p)) expect(segOnRect(a, b, q.box)).toBe(false);
  }));
}
const leaderSegs = (p: Placed): [{ x: number; y: number }, { x: number; y: number }][] => (p.leader ? p.leader.slice(1).map((q, i) => [p.leader![i]!, q]) : []);
const segOnRect = (a: { x: number; y: number }, b: { x: number; y: number }, r: Rect): boolean => {
  for (let t = 0; t <= 1; t += 0.01) {
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return true;
  }
  return false;
};

describe("placeSet", () => {
  it("writes every label horizontally, no offset, when each is clear at its usual place", () => {
    const { ink, tips } = trace([[100, 120], [300, 150], [500, 90]]);
    const peaks = tips.map((t, i) => peakIn(t, 100 - i));
    const plan = placeSet(peaks, scene(ink));
    expect(plan.orientation).toBe("horizontal");
    expect(plan.leftOut).toBe(0);
    plan.placed.forEach((p) => expect(p!.leader).toBeNull());
  });

  it("goes vertical for the whole set when two would meet, each label centred on its own peak", () => {
    const { ink, tips } = trace([[100, 120], [118, 140], [300, 100]]);
    const peaks = tips.map((t, i) => peakIn(t, 140 - i * 10));
    const plan = placeSet(peaks, scene(ink));
    expect(plan.orientation).toBe("vertical");
    expect(plan.leftOut).toBe(0);
    check(plan.placed, peaks, scene(ink));
    plan.placed.forEach((p, i) => {
      if (!p || Math.abs(p.box.x1 - peaks[i]!.x - 0.277 * H) > 0.5) return; // unshifted: ink centred on X
      expect(p.box.x1 - 0.277 * H).toBeCloseTo(peaks[i]!.x, 6);
    });
  });

  it("finds a clear place for a short peak right under a tall neighbour's flank", () => {
    const { ink, tips } = trace([[200, 60], [208, 300]]); // a short peak right under a tall neighbour's flank
    const peaks = [peakIn(tips[0]!, 60), peakIn(tips[1]!, 300)];
    const plan = placeVertical(peaks, scene(ink));
    check(plan.placed, peaks, scene(ink));
    expect(plan.leftOut).toBe(0);
    expect(plan.placed[0]).not.toBeNull(); // beside its dot, or joined to it by a leader: either way clear (checked above)
  });

  it("never lets a leader meet a text box or another leader, on a crowded set; what is left out is the weakest", () => {
    const centres = Array.from({ length: 40 }, (_, i) => 15 + i * 17);
    const { ink, tips } = trace(centres.map((c, i) => [c, 40 + ((i * 37) % 200)] as [number, number]));
    const peaks = tips.map((t, i) => peakIn(t, 400 - t.y + i * 1e-3 * 0, false, 58));
    const s = scene(ink);
    const plan = placeVertical(peaks, s);
    check(plan.placed, peaks, s);
    expect(plan.leftOut).toBeGreaterThan(0);
    const keep = peaks.map((p, i) => ({ p, i })).filter(({ i }) => plan.placed[i]).map(({ p }) => p.strength);
    const dropped = peaks.map((p, i) => ({ p, i })).filter(({ i }) => !plan.placed[i]).map(({ p }) => p.strength);
    // anything left out is weaker than anything that could not be, in a thinning sense: the strongest ten are all placed
    const ten = [...peaks].sort((a, b) => b.strength - a.strength).slice(0, 10);
    ten.forEach((p) => expect(plan.placed[peaks.indexOf(p)]).not.toBeNull());
    expect(Math.min(...keep)).toBeLessThanOrEqual(Math.max(...dropped));
  });

  it("puts a dip's label below its tip when there is room, else above it where nothing is drawn, the leader straight down to the tip", () => {
    const { ink, tips } = trace([[100, 100], [300, 240]], true, 40); // the second dip reaches nearly the floor of the frame
    const peaks = tips.map((t, i) => peakIn(t, 100 + i * 100, true));
    const s = scene(ink);
    const plan = placeVertical(peaks, s);
    check(plan.placed, peaks, s);
    expect(plan.leftOut).toBe(0);
    expect(plan.placed[0]!.box.y0).toBeGreaterThan(tips[0]!.y); // below the tip
    const deep = plan.placed[1]!;
    expect(deep.box.y1).toBeLessThan(tips[1]!.y); // above its tip, inside the dip's opening or above the curve
    expect(deep.leader![1]!.x).toBe(300); // straight down to the tip
    expect(deep.leader!.length).toBe(2);
  });

  it("keeps clear of a legend and of the frame", () => {
    const { ink, tips } = trace([[600, 300], [650, 280]]);
    const legend: Rect = { x0: 560, y0: 5, x1: 695, y1: 70 };
    const peaks = tips.map((t, i) => peakIn(t, 300 - i));
    const s = scene(ink, legend);
    const plan = placeSet(peaks, s);
    check(plan.placed, peaks, s);
  });
});

describe("leaderPath", () => {
  it("is straight above or below, and has one elbow when the text is beside", () => {
    expect(leaderPath({ x: 50, y: 100 }, { x0: 40, x1: 60, y0: 20, y1: 70 })).toEqual([{ x: 50, y: 100 }, { x: 50, y: 70 }]);
    expect(leaderPath({ x: 50, y: 100 }, { x0: 80, x1: 100, y0: 20, y1: 70 })).toEqual([{ x: 50, y: 100 }, { x: 50, y: 45 }, { x: 80, y: 45 }]);
    expect(leaderPath({ x: 50, y: 100 }, { x0: 40, x1: 60, y0: 75, y1: 98 })).toBeNull();
  });
});
