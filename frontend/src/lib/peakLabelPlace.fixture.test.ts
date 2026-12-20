// The screen's placement against the shared cases (tests/fixtures/wire/peak_labels.json): the export's twin, calc/peak_label_place.py,
// is held to the same numbers by tests/test_peak_label_place.py.
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/peak_labels.json";
import { InkIndex } from "./peakLabelFit";
import { placeSet, type PeakIn } from "./peakLabelPlace";

interface Case {
  name: string; frame: number[]; ink: number[][]; legend: number[] | null; peaks: [number, number, boolean, number, number, number][];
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
});
