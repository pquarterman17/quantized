// The brackets placed by hand (plan item 53, S25): the one stacking rule, and the wire fixture the export's test loads too
// (`tests/fixtures/wire/sig_hand.json`, the Python half is `tests/test_sig_hand_wire.py`).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { HandBracket } from "../../lib/sigHand";
import { buildComparisons } from "../../lib/statComparisons";
import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { layoutComparisons, groupTops, groupSlots } from "./statCompareLayout";
import { comparisonWire } from "./statExportDomain";
import { applyHand, detachedEnds, groupLabels } from "./statHandLayout";
import type { StatDrawData } from "./statRender";

interface Fixture {
  groups: { label: string; values: number[] }[];
  auto: { a: number; b: number; p: number }[];
  cases: { name: string; hand: HandBracket[]; skipped: number; brackets: { a: number; b: number; y: number; label: string; tick?: number; look?: Record<string, unknown>; hand?: string }[]; top: number }[];
}
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/sig_hand.json");
const fx = JSON.parse(readFileSync(FIXTURE, "utf8")) as Fixture;

const draw = (): Extract<StatDrawData, { mode: "box" }> => ({
  mode: "box", boxes: fx.groups.map((g) => ({ ...boxStatsClient(g.values), label: g.label })),
  valueLabel: "y", groupLabel: "g", marks: resolveStatMarks("box", {}),
});
const auto = (d: Extract<StatDrawData, { mode: "box" }>) => {
  const r = buildComparisons("tukey", "brackets", false, [0, 0, 0, 0], fx.auto, null);
  if ("error" in r) throw new Error(r.error);
  return layoutComparisons(d, r, [0, 1, 2, 3]);
};
const touches = (a: { a: number; b: number; y: number }, b: { a: number; b: number; y: number }, step: number) => a.a <= b.b && b.a <= a.b && Math.abs(a.y - b.y) < step;

describe("hand brackets wire fixture", () => {
  for (const c of fx.cases) {
    it(c.name, () => {
      const d = draw();
      const { marks, skipped } = applyHand(d, auto(d), c.hand);
      if (process.env.SIG_WIRE_PRINT) console.log(c.name, JSON.stringify({ skipped, top: marks.top, brackets: marks.brackets }));
      expect(skipped).toBe(c.skipped);
      expect(marks.brackets.map((b) => [b.a, b.b, b.label, b.hand ?? null])).toEqual(c.brackets.map((b) => [b.a, b.b, b.label, b.hand ?? null]));
      marks.brackets.forEach((b, i) => expect(b.y).toBeCloseTo(c.brackets[i].y, 9));
      marks.brackets.forEach((b, i) => expect(b.tick === undefined).toBe(c.brackets[i].tick === undefined));
      marks.brackets.forEach((b, i) => c.brackets[i].tick !== undefined && expect(b.tick).toBeCloseTo(c.brackets[i].tick as number, 9));
      marks.brackets.forEach((b, i) => expect(b.look ?? null).toEqual(c.brackets[i].look ?? null));
      expect(marks.top).toBeCloseTo(c.top, 9);
      // what the export is sent is exactly this layout
      expect(comparisonWire({ ...d, comparisons: marks })).toEqual({ comparisons: marks });
    });
  }
});

describe("the stacking rule", () => {
  it("clears the data, the automatic brackets and each other, however they were dropped", () => {
    const d = draw();
    const hand: HandBracket[] = [
      { id: "h1", a: "a", b: "b", text: "ns" }, { id: "h2", a: "b", b: "d", text: "*", y: -100 }, { id: "h3", a: "a", b: "d", text: "***", y: 0 },
      { id: "h4", a: "c", b: "d", text: "p = 0.0123", y: groupTops(d)[3] },
    ];
    const { marks } = applyHand(d, auto(d), hand);
    const tops = groupTops(d);
    const slots = groupSlots(d);
    for (const b of marks.brackets) for (const [g, s] of slots.entries()) if (s >= b.a && s <= b.b) expect(b.y).toBeGreaterThan(tops[g]);
    for (const [i, p] of marks.brackets.entries()) for (const q of marks.brackets.slice(i + 1)) expect(touches(p, q, 0.05)).toBe(false);
    expect(marks.top).toBeGreaterThan(Math.max(...marks.brackets.map((b) => b.y)));
  });

  it("keeps a bracket dropped high where it was dropped", () => {
    const d = draw();
    const { marks } = applyHand(d, null, [{ id: "h1", a: "a", b: "b", text: "*", y: 500 }]);
    expect(marks.brackets[0].y).toBe(500);
  });

  it("a plot without hand brackets keeps its automatic marks as they were", () => {
    const d = draw();
    const a = auto(d);
    expect(applyHand(d, a, []).marks).toEqual(a);
  });

  it("does not draw a bracket whose group is not on the plot, and counts it", () => {
    const d = draw();
    expect(applyHand(d, null, [{ id: "h1", a: "a", b: "zzz", text: "*" }])).toMatchObject({ skipped: 1, marks: { brackets: [] } });
  });

  it("detaches an automatic bracket: its ends are the groups' labels", () => {
    expect(detachedEnds(draw(), 0, 2)).toEqual(["a", "c"]);
    expect(groupLabels(draw())).toEqual(["a", "b", "c", "d"]);
  });
});
