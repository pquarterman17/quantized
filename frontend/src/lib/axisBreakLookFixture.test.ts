// Break gap / share / own step -- screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/axis_break_look.json`;
// the backend half is `tests/test_axis_break_look.py`). Regenerate only after a DELIBERATE rule change:
//   AXIS_BREAK_LOOK_FIXTURE_WRITE=1 npx vitest run src/lib/axisBreakLookFixture.test.ts
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { breakModel, modelAutoRange, modelBackward, modelForward, modelTicks, movesPositions, readBreakLook, type RowLook } from "./axisBreakLook";
import type { AxisBreak } from "./axisBreaks";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "axis_break_look.json");

interface Case { name: string; breaks: [number, number][]; rows: (RowLook | null)[]; data: [number, number]; view: [number, number]; step: number | null; samples: number[] }

const CASES: Case[] = [
  { name: "gap only", breaks: [[12, 990]], rows: [{ gap: 10 }], data: [0, 1010], view: [0, 1012], step: null, samples: [0, 12, 500, 990, 1010] },
  { name: "share of the part after", breaks: [[12, 990]], rows: [{ share: 30 }], data: [0, 1010], view: [0, 1012], step: null, samples: [0, 12, 500, 990, 1000, 1010] },
  { name: "gap, share and own step", breaks: [[10, 100], [120, 1000]], rows: [{ gap: 5, share: 20 }, { share: 40, step: 100 }], data: [0, 1030], view: [0, 1030], step: null, samples: [5, 10, 55, 100, 110, 120, 560, 1000, 1030] },
  { name: "own step only", breaks: [[12, 990]], rows: [{ step: 4 }], data: [0, 1010], view: [0, 1012], step: 2, samples: [4, 992] },
  { name: "too much typed: not used", breaks: [[12, 990]], rows: [{ gap: 30, share: 70 }], data: [0, 1010], view: [0, 1012], step: null, samples: [0, 12, 990, 1010] },
  { name: "share with no data in the part", breaks: [[12, 990]], rows: [{ share: 30 }], data: [0, 800], view: [0, 1000], step: null, samples: [0, 12, 990, 1000] },
];

const round = (v: number): number => Number(v.toPrecision(12));

function compute(c: Case) {
  const breaks: AxisBreak[] = c.breaks;
  const rows = c.rows.map((r) => r ?? undefined);
  const m = breakModel(breaks, rows, c.data[0], c.data[1]);
  const forward = c.samples.map((v) => modelForward(v, m));
  return {
    ...c,
    gaps: m.gaps.map(round),
    slopes: m.slopes.map(round),
    forward: forward.map(round),
    backward: forward.map((p) => round(modelBackward(p, m))),
    ticks: modelTicks(c.view[0], c.view[1], m, c.step),
    autoRange: modelAutoRange(c.data[0], c.data[1], m).map(round),
  };
}

describe("axis break look -- the shared screen/export wire fixture", () => {
  it("a share gives the part after the break that share of the axis", () => {
    const m = breakModel([[12, 990]], [{ share: 30 }], 0, 1010);
    const total = modelForward(1010, m) - modelForward(0, m);
    expect((modelForward(1010, m) - modelForward(990, m)) / total).toBeCloseTo(0.3, 9);
  });

  it("a typed gap is that percent of the axis", () => {
    const m = breakModel([[12, 990]], [{ gap: 10 }], 0, 1010);
    const total = modelForward(1010, m) - modelForward(0, m);
    expect((modelForward(990, m) - modelForward(12, m)) / total).toBeCloseTo(0.1, 9);
  });

  it("reads a saved value when it is read: by the break's own from, invalid values dropped", () => {
    const got = readBreakLook({ rows: [{ at: 990, gap: 5 }, { at: 12, gap: -1, share: 95, step: 0 }, { at: 1, gap: 4 }] }, [[12, 990]]);
    expect(got.rows).toEqual([undefined]);
    expect(readBreakLook({ one: true, rows: [{ at: 12, step: 3 }] }, [[12, 990]])).toEqual({ one: true, rows: [{ step: 3 }] });
    expect(movesPositions([{ step: 3 }])).toBe(false);
  });

  it("matches the committed fixture the backend half reads", () => {
    const fresh = { cases: CASES.map(compute) };
    if (process.env.AXIS_BREAK_LOOK_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(fresh, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(fresh)));
  });
});
