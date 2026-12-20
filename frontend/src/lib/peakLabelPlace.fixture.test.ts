// The screen's placement against the shared cases (tests/fixtures/wire/peak_labels.json): the export's twin, calc/peak_label_place.py,
// is held to the same numbers by tests/test_peak_label_place.py.
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/peak_labels.json";
import { InkIndex } from "./peakLabelFit";
import { placeSet, segmentHitsRect, type PeakIn } from "./peakLabelPlace";

interface Case {
  name: string; frame: number[]; ink: number[][]; legend: number[] | null; obstacles?: number[][]; peaks: [number, number, boolean, number, number, number][];
  expect: { orientation: string; placed: ({ box: number[]; dx: number; dy: number; rot: number; leader: number[][] | null } | null)[] };
}

describe("peak labels: the shared placement cases", () => {
  for (const c of (fixture as unknown as { cases: Case[] }).cases) {
    it(c.name, () => {
      const peaks: PeakIn[] = c.peaks.map(([x, y, dip, strength, w, h]) => ({ x, y, dip, strength, w, h }));
      const plan = placeSet(peaks, {
        frame: { x0: c.frame[0]!, y0: c.frame[1]!, x1: c.frame[2]!, y1: c.frame[3]! },
        ink: new InkIndex(c.ink.map((p) => p[0]!), c.ink.map((p) => p[1]!)),
        legend: c.legend ? { x0: c.legend[0]!, y0: c.legend[1]!, x1: c.legend[2]!, y1: c.legend[3]! } : null,
        obstacles: (c.obstacles ?? []).map((r) => ({ x0: r[0]!, y0: r[1]!, x1: r[2]!, y1: r[3]! })),
      });
      expect(plan.orientation).toBe(c.expect.orientation);
      plan.placed.forEach((got, i) => {
        const exp = c.expect.placed[i];
        if (!exp) { expect(got).toBeNull(); return; }
        expect([got!.box.x0, got!.box.y0, got!.box.x1, got!.box.y1]).toEqual(exp.box.map((v) => expect.closeTo(v, 4)));
        expect([got!.dx, got!.dy, got!.rot]).toEqual([expect.closeTo(exp.dx, 4), expect.closeTo(exp.dy, 4), exp.rot]);
        expect(got!.leader?.map((q) => [q.x, q.y]) ?? null).toEqual(exp.leader ? exp.leader.map((q) => q.map((v) => expect.closeTo(v, 4))) : null);
      });
    });
  }

  // The reading rules: a label must never read as another peak's.
  for (const c of (fixture as unknown as { cases: Case[] }).cases) {
    it(`no label reads as another peak's: ${c.name}`, () => {
      const peaks: PeakIn[] = c.peaks.map(([x, y, dip, strength, w, h]) => ({ x, y, dip, strength, w, h }));
      const plan = placeSet(peaks, {
        frame: { x0: c.frame[0]!, y0: c.frame[1]!, x1: c.frame[2]!, y1: c.frame[3]! },
        ink: new InkIndex(c.ink.map((p) => p[0]!), c.ink.map((p) => p[1]!)),
        legend: c.legend ? { x0: c.legend[0]!, y0: c.legend[1]!, x1: c.legend[2]!, y1: c.legend[3]! } : null,
        obstacles: (c.obstacles ?? []).map((r) => ({ x0: r[0]!, y0: r[1]!, x1: r[2]!, y1: r[3]! })),
      });
      const v = { leaderNearDot: 0, boxOnDot: 0, tooFar: 0, order: 0, endToEnd: 0, onObstacle: 0 };
      const obs = (c.obstacles ?? []).map((r) => ({ x0: r[0]!, y0: r[1]!, x1: r[2]!, y1: r[3]! }));
      plan.placed.forEach((a, i) => {
        if (!a) return;
        const p = peaks[i]!;
        for (const r of obs) {
          if (a.box.x0 < r.x1 && r.x0 < a.box.x1 && a.box.y0 < r.y1 && r.y0 < a.box.y1) v.onObstacle++;
          const l = a.leader ?? [];
          for (let k = 0; k + 1 < l.length; k++) if (segmentHitsRect(l[k]!, l[k + 1]!, r)) v.onObstacle++;
        }
        if (a.rot !== 90) return;
        peaks.forEach((q, j) => {
          if (j === i || Math.hypot(q.x - p.x, q.y - p.y) <= 5) return; // a weaker dot on this one is left out
          if (a.box.x0 - 5 < q.x && q.x < a.box.x1 + 5 && a.box.y0 - 5 < q.y && q.y < a.box.y1 + 5) v.boxOnDot++;
          const l = a.leader ?? [];
          for (let k = 0; k + 1 < l.length; k++) {
            const [u, w] = [l[k]!, l[k + 1]!];
            const vx = w.x - u.x, vy = w.y - u.y, l2 = vx * vx + vy * vy;
            const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - u.x) * vx + (q.y - u.y) * vy) / l2));
            if (Math.hypot(u.x + t * vx - q.x, u.y + t * vy - q.y) < 5 - 1e-6) v.leaderNearDot++;
          }
        });
        const ci = (a.box.x0 + a.box.x1) / 2;
        if (Math.abs(ci - p.x) > 2.75 * p.h + 1e-6) v.tooFar++;
        for (let j = i + 1; j < peaks.length; j++) {
          const b = plan.placed[j];
          if (!b || b.rot !== 90) continue;
          const cj = (b.box.x0 + b.box.x1) / 2;
          const dx = p.x - peaks[j]!.x;
          if ((dx > 0 && ci < cj - 0.5) || (dx < 0 && ci > cj + 0.5)) v.order++;
          if (a.box.x0 < b.box.x1 && b.box.x0 < a.box.x1 && Math.max(b.box.y0 - a.box.y1, a.box.y0 - b.box.y1) < (0.8 * p.h) / 1.3 - 1e-6) v.endToEnd++;
        }
      });
      expect(v).toEqual({ leaderNearDot: 0, boxOnDot: 0, tooFar: 0, order: 0, endToEnd: 0, onObstacle: 0 });
    });
  }

  it("two dots on top of each other: the stronger is labelled, the weaker left out", () => {
    const c = (fixture as unknown as { cases: Case[] }).cases.find((k) => k.name.includes("two dots"))!;
    const peaks: PeakIn[] = c.peaks.map(([x, y, dip, strength, w, h]) => ({ x, y, dip, strength, w, h }));
    const plan = placeSet(peaks, { frame: { x0: c.frame[0]!, y0: c.frame[1]!, x1: c.frame[2]!, y1: c.frame[3]! }, ink: new InkIndex(c.ink.map((p) => p[0]!), c.ink.map((p) => p[1]!)) });
    expect(plan.placed.map((p) => p !== null)).toEqual([true, false, true, true]);
  });
});
