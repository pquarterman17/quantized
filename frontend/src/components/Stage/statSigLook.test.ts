// The significance marks' look through the layout, the painter and the double-click hit test (plan item 53, S27/P78/S25): gap and tips move
// the laid-out numbers, the text and line part rides on the marks, an unset look paints exactly what it always did.

import { describe, expect, it } from "vitest";

import { buildComparisons } from "../../lib/statComparisons";
import { cleanSigLook, sigLookWire } from "../../lib/sigLook";
import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { layoutComparisons } from "./statCompareLayout";
import { drawComparisons, sigFont } from "./statDrawComparisons";
import { comparisonWire } from "./statExportDomain";
import { plotRect, type StatDrawData } from "./statRender";
import { sigMarkAt } from "./statSigHit";
import { FIGURE_FAMILY } from "../../lib/figureFont";

const G = [{ label: "a", values: [1, 2, 3] }, { label: "b", values: [4, 5, 6] }, { label: "c", values: [9, 10, 11] }];
const draw = (): Extract<StatDrawData, { mode: "box" }> => ({
  mode: "box", boxes: G.map((g) => ({ ...boxStatsClient(g.values), label: g.label })), valueLabel: "y", groupLabel: "g", marks: resolveStatMarks("box", {}),
});
const res = () => {
  const r = buildComparisons("tukey", "brackets", false, [2, 5, 10], [{ a: 0, b: 2, p: 0.001 }], null);
  if ("error" in r) throw new Error(r.error);
  return r;
};
function rec() {
  const calls: unknown[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push([k, ...a, { w: t.lineWidth, f: t.fillStyle, s: t.strokeStyle, font: t.font }]); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe("layout", () => {
  it("an unset look lays out as before and adds no key", () => {
    const plain = layoutComparisons(draw(), res(), [0, 1, 2]);
    expect(layoutComparisons(draw(), res(), [0, 1, 2], undefined)).toEqual(plain);
    expect("look" in plain).toBe(false);
  });
  it("the default percentages are the layout's own", () => {
    const plain = layoutComparisons(draw(), res(), [0, 1, 2]);
    const same = layoutComparisons(draw(), res(), [0, 1, 2], { gap: 3, tip: 2 });
    expect(same.brackets[0].y).toBeCloseTo(plain.brackets[0].y, 12);
    expect(same.tick).toBeCloseTo(plain.tick, 12);
  });
  it("gap and tip move the bracket and its tips, and the text part rides on the marks", () => {
    const plain = layoutComparisons(draw(), res(), [0, 1, 2]);
    const look = cleanSigLook({ gap: 9, tip: 5, size: 9, color: "#aa0000" });
    const m = layoutComparisons(draw(), res(), [0, 1, 2], look);
    expect(m.brackets[0].y).toBeGreaterThan(plain.brackets[0].y);
    expect(m.tick).toBeCloseTo(plain.tick * 2.5, 12);
    expect(m.look).toEqual(sigLookWire(look));
    expect(comparisonWire({ ...draw(), comparisons: m }).comparisons?.look).toEqual(m.look); // the export posts it verbatim
  });
});

describe("room for a large size", () => {
  const all = () => {
    const r = buildComparisons("tukey", "brackets", false, [2, 5, 10], [{ a: 0, b: 1, p: 0.001 }, { a: 1, b: 2, p: 0.001 }, { a: 0, b: 2, p: 0.001 }], null);
    if ("error" in r) throw new Error(r.error);
    return r;
  };
  it("stacked brackets clear each other's label and tips, and the domain holds the top label, at 24 pt, gap 0, tip 10 %", () => {
    const look = cleanSigLook({ size: 24, gap: 0, tip: 10 });
    const m = layoutComparisons(draw(), all(), [0, 1, 2], look);
    const span = (m.top - Math.min(...m.brackets.map((b) => b.y))) ; // the reserved room above the lowest bracket
    const ys = m.brackets.map((b) => b.y).sort((a, b) => a - b);
    const plain = layoutComparisons(draw(), all(), [0, 1, 2]);
    const unit = plain.tick / 0.02; // the value span
    const textH = Math.max((24 * 1.5) / 150, 1.45 * (24 / 60)); // the larger of the typed line height and the label room on the 60 pt reference of a typed size
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(((24 * 1.5) / 150 + 0.1) * unit - 1e-9);
    expect(m.top).toBeCloseTo(ys[ys.length - 1] + textH * unit, 9);
    expect(span).toBeGreaterThan(0);
    // the tips never hang into the data: the lowest bracket stands at least one tip above what it spans
    const tops = plain.brackets.map((b) => b.y);
    expect(ys[0]).toBeGreaterThanOrEqual(Math.min(...tops) - 0.03 * unit + 0.1 * unit - 1e-9);
  });
  it("a bigger size reserves more room, an untouched look the old room", () => {
    const small = layoutComparisons(draw(), all(), [0, 1, 2], cleanSigLook({ size: 8 }));
    const big = layoutComparisons(draw(), all(), [0, 1, 2], cleanSigLook({ size: 24 }));
    expect(big.top).toBeGreaterThan(small.top);
    expect(layoutComparisons(draw(), all(), [0, 1, 2], cleanSigLook({ color: "#aa0000" })).top).toBeCloseTo(layoutComparisons(draw(), all(), [0, 1, 2]).top, 12);
  });
});

describe("painter", () => {
  const slots = [0, 1, 2].map((i) => ({ cx: (i + 0.5) / 3, halfWidth: 0.1 }));
  const rect = { x: 0, y: 0, w: 300, h: 100 };
  const marks = { note: "n", brackets: [{ a: 0, b: 2, y: 50, label: "**" }], letters: [], tick: 5, top: 60 };
  it("paints the look's colour, width, size and weight; none set paints the old call log", () => {
    const a = rec();
    drawComparisons(a.ctx, rect, slots, (v) => 100 - v, marks, "#000");
    const b = rec();
    drawComparisons(b.ctx, rect, slots, (v) => 100 - v, { ...marks, look: null as never }, "#000");
    expect(b.calls).toEqual(a.calls);
    const c = rec();
    drawComparisons(c.ctx, rect, slots, (v) => 100 - v, { ...marks, look: { family: "DejaVu Serif", size: 12, bold: true, color: "#aa0000", line_width: 2.5 } }, "#000");
    const text = c.calls.find((x) => x[0] === "fillText")!.at(-1) as { f: string; font: string };
    expect(text.f).toBe("#aa0000");
    expect(text.font).toBe(`bold 16px "DejaVu Serif", serif, ${FIGURE_FAMILY}`);
    expect((c.calls.find((x) => x[0] === "stroke")!.at(-1) as { w: number; s: string })).toMatchObject({ w: 2.5, s: "#aa0000" });
  });
  it("sigFont keeps the plain font when nothing of the text is set", () => {
    expect(sigFont(11, { family: null, size: null, bold: false, color: "#aa0000", line_width: 2 })).toBe(sigFont(11, null));
  });
});

describe("double-click hit", () => {
  it("answers on a bracket's line and label, not beside it, and never without marks", () => {
    const d = draw();
    const m = layoutComparisons(d, res(), [0, 1, 2]);
    const withMarks = { ...d, comparisons: m } as StatDrawData;
    const rect = plotRect(600, 400, withMarks);
    let hits = 0;
    let blank = 0;
    for (let x = rect.x; x < rect.x + rect.w; x += 3) for (let y = rect.y; y < rect.y + rect.h; y += 3) { if (sigMarkAt(withMarks, 600, 400, x, y)) hits++; else blank++; }
    expect(hits).toBeGreaterThan(20);
    expect(blank).toBeGreaterThan(hits * 5);
    expect(sigMarkAt(d, 600, 400, rect.x + 10, rect.y + 10)).toBe(false);
    expect(sigMarkAt(null, 600, 400, 5, 5)).toBe(false);
  });
});
