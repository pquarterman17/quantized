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
import { layoutComparisons, layoutMetrics, groupTops, groupSlots } from "./statCompareLayout";
import { comparisonWire } from "./statExportDomain";
import { applyHand, detachedEnds, groupLabels } from "./statHandLayout";
import type { StatDrawData } from "./statRender";

interface Fixture {
  groups: { label: string; values: number[] }[];
  auto: { a: number; b: number; p: number }[];
  cases: { name: string; auto?: { a: number; b: number; p: number }[]; hand: HandBracket[]; skipped: number; brackets: { a: number; b: number; y: number; label: string; tick?: number; look?: Record<string, unknown>; hand?: string }[]; top: number }[];
}
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/sig_hand.json");
const fx = JSON.parse(readFileSync(FIXTURE, "utf8")) as Fixture;

const draw = (): Extract<StatDrawData, { mode: "box" }> => ({
  mode: "box", boxes: fx.groups.map((g) => ({ ...boxStatsClient(g.values), label: g.label })),
  valueLabel: "y", groupLabel: "g", marks: resolveStatMarks("box", {}),
});
const auto = (d: Extract<StatDrawData, { mode: "box" }>, pairs = fx.auto) => {
  const r = buildComparisons("tukey", "brackets", false, [0, 0, 0, 0], pairs, null);
  if ("error" in r) throw new Error(r.error);
  return layoutComparisons(d, r, [0, 1, 2, 3]);
};
const touches = (a: { a: number; b: number; y: number }, b: { a: number; b: number; y: number }, step: number) => a.a <= b.b && b.a <= a.b && Math.abs(a.y - b.y) < step;

/** No label box (its width, one line and 0.3 em above) meets any bracket's line or tip: checked on plain numbers, apart from the rule's own code. */
function expectNoText(m: ReturnType<typeof applyHand>["marks"], d: Extract<StatDrawData, { mode: "box" }>): void {
  const em = layoutMetrics(d).em;
  const slotCount = Math.max(...groupSlots(d)) + 1;
  const boxes = m.brackets.map((b) => {
    const half = (b.label.length * 0.62 * (b.look?.size ? b.look.size * (4 / 3) : 11)) / 2 / (500 / slotCount);
    const mid = (b.a + b.b) / 2;
    return { x0: mid - half, x1: mid + half, y0: b.y, y1: b.y + 1.45 * (b.look?.size ? (b.look.size / 150) * layoutMetrics(d).s : em) };
  });
  m.brackets.forEach((q, j) => boxes.forEach((bx, i) => {
    if (i === j) return;
    const onLine = q.y >= bx.y0 && q.y <= bx.y1 && q.a <= bx.x1 && bx.x0 <= q.b;
    const tick = q.tick ?? m.tick;
    const onTip = [q.a, q.b].some((x) => x >= bx.x0 && x <= bx.x1) && q.y - tick <= bx.y1 && q.y >= bx.y0;
    expect({ label: m.brackets[i].label, line: q.label, onLine, onTip }).toMatchObject({ onLine: false, onTip: false });
  }));
}

describe("hand brackets wire fixture", () => {
  for (const c of fx.cases) {
    it(c.name, () => {
      const d = draw();
      const { marks, skipped } = applyHand(d, auto(d, c.auto), c.hand);
      if (process.env.SIG_WIRE_PRINT) console.log(c.name, JSON.stringify({ skipped, top: marks.top, brackets: marks.brackets }));
      expect(skipped).toBe(c.skipped);
      expect(marks.brackets.map((b) => [b.a, b.b, b.label, b.hand ?? null])).toEqual(c.brackets.map((b) => [b.a, b.b, b.label, b.hand ?? null]));
      marks.brackets.forEach((b, i) => expect(b.y).toBeCloseTo(c.brackets[i].y, 9));
      marks.brackets.forEach((b, i) => expect(b.tick === undefined).toBe(c.brackets[i].tick === undefined));
      marks.brackets.forEach((b, i) => c.brackets[i].tick !== undefined && expect(b.tick).toBeCloseTo(c.brackets[i].tick as number, 9));
      marks.brackets.forEach((b, i) => expect(b.look ?? null).toEqual(c.brackets[i].look ?? null));
      expect(marks.top).toBeCloseTo(c.top, 9);
      // what the export is sent is exactly this layout
      expectNoText(marks, d);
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

describe("a bar chart's n= captions", () => {
  it("stand clear of every bracket's line and tip, under any look", () => {
    const d = {
      mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false,
      data: { seriesLabels: ["s0"], groups: ["g1", "g2", "g3"].map((label, i) => ({ label, series: [{ mean: 2 + i, sem: 0.1, n: 10 }] })) },
      marks: resolveStatMarks("bar", {} as never),
    } as unknown as Parameters<typeof applyHand>[0];
    for (const look of [undefined, { size: 14 }, { tip: 6 }]) {
      const { marks } = applyHand(d, null, [{ id: "h1", a: "g1", b: "g2", text: "*" }, { id: "h2", a: "g2", b: "g3", text: "**" }, { id: "h3", a: "g1", b: "g3", text: "ns" }], look);
      const m = layoutMetrics(d, look);
      const tops = groupTops(d);
      for (const b of marks.brackets) {
        const hit = groupSlots(d).flatMap((s, g) => (s >= b.a && s <= b.b ? [tops[g]] : []));
        // the line's tips hang by `tick`: their feet are above the caption's top (a line of text and its gap above the whisker)
        expect(b.y - (b.tick ?? marks.tick)).toBeGreaterThanOrEqual(Math.max(...hit) + m.caption - 1e-9);
      }
    }
  });
});
