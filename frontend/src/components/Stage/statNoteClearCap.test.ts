// A letter over a bar clears the bar's error cap by a gap in points (`statNoteClearCap`); the lift is pinned by `tests/fixtures/wire/stat_note_lift.json`,
// which `tests/test_stat_note_lift.py` draws too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { Annotation } from "../../lib/types";
import { barCaps, capOver, CAP_GAP_PT, liftedStack, liftedTop, liftLetters } from "./statNoteClearCap";
import { inkedNote, inkedShape } from "../../lib/statNoteInk";
import type { StatDrawData } from "./statRender";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/stat_note_lift.json"), "utf-8")) as {
  gap_pt: number;
  stacks: { name: string; h: number; lo: number; hi: number; cap: number; size: number; y: number[]; others?: number[]; expect: number[]; rise?: number }[];
  cases: { name: string; h: number; lo: number; hi: number; cap: number; y: number; size: number; expect: number }[];
};

const serie = (mean: number, err: number) => ({ mean, sem: err, n: 5, err });
const BAR = {
  mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false,
  data: { seriesLabels: ["C", "M", "L"], groups: [{ label: "0", series: [serie(16, 3), serie(16, 2), serie(15, 1.5)] }, { label: "28", series: [serie(22, 4), serie(23, 4), serie(21, 4)] }] },
} as unknown as StatDrawData;

const note = (x: number, y: number, text = "b", extra: Partial<Annotation> = {}): Annotation =>
  ({ id: "figann-x-0", x, y, text, corner: true, anchor: "data", ...extra }) as Annotation;

describe("a letter over a bar clears its cap", () => {
  it("shares the lift with the export (wire fixture)", () => {
    expect(FIX.gap_pt).toBe(CAP_GAP_PT);
    for (const c of FIX.cases) {
      const perUnit = c.h / (c.hi - c.lo);
      const up = liftedTop(c.y * perUnit, c.cap * perUnit, c.size, FIX.gap_pt);
      expect(up / perUnit, c.name).toBeCloseTo(c.expect, 6);
      // the screen: px are 4/3 of a point, y runs down
      const k = 4 / 3;
      const frame = { yPx: (v: number) => (c.h - (v - c.lo) * perUnit) * k, yVal: (px: number) => c.lo + (c.h - px / k) / perUnit };
      const bar = { lo: 0, hi: 3, top: c.cap };
      expect(liftLetters(frame, [{ y: c.y, bar, sizePx: c.size * k, others: [] }], c.hi).ys[0], c.name).toBeCloseTo(c.expect, 6);
    }
  });

  it("keeps letters stacked over one bar apart, over a bracket and below the frame's edge, as the export does", () => {
    for (const c of FIX.stacks) {
      const perUnit = c.h / (c.hi - c.lo);
      const k = 4 / 3;
      const frame = { yPx: (v: number) => (c.h - (v - c.lo) * perUnit) * k, yVal: (px: number) => c.lo + (c.h - px / k) / perUnit };
      const bar = { lo: 0, hi: 3, top: c.cap };
      const out = liftLetters(frame, c.y.map((y) => ({ y, bar, sizePx: c.size * k, others: c.others ?? [] })), c.hi);
      out.ys.forEach((y, i) => expect(y, c.name).toBeCloseTo(c.expect[i]!, 6));
      expect(out.rise / k, c.name).toBeCloseTo(c.rise ?? 0, 6);
      const up = liftedStack(c.y.map((y) => y * perUnit), c.cap * perUnit, c.y.map(() => c.size), FIX.gap_pt, [...(c.others ?? []), c.hi].map((v) => v * perUnit));
      up.forEach((v, i) => expect(v / perUnit, c.name).toBeCloseTo(c.expect[i]!, 6));
    }
  });

  it("never lets the boxes of a stack intersect, on any plot height", () => {
    for (const h of [120, 140, 200, 400, 1000]) {
      const perUnit = h / 40;
      const k = 4 / 3;
      const frame = { yPx: (v: number) => (h - v * perUnit) * k, yVal: (px: number) => h / perUnit - px / k / perUnit };
      const bar = { lo: 0, hi: 3, top: 20 };
      const sizePx = 8 * k;
      const ys = liftLetters(frame, [24, 22, 26].map((y) => ({ y, bar, sizePx, others: [] })), 40).ys;
      const boxes = ys.map((y) => [-frame.yPx(y) - 1.3 * sizePx, -frame.yPx(y)] as const).sort((a, b) => a[0] - b[0]);
      boxes.forEach((b, i) => { if (i) expect(b[0], `h=${h}`).toBeGreaterThanOrEqual(boxes[i - 1]![1] - 1e-6); });
      expect(boxes[0]![0]).toBeGreaterThanOrEqual(-frame.yPx(20) + 4 - 1e-6); // the lowest clears the cap by the gap
      const edge = -frame.yPx(40); // no box crosses the frame's top edge: each is wholly under it or wholly over it
      boxes.forEach((b) => expect(b[1] <= edge + 1e-6 || b[0] >= edge + 4 - 1e-6, `h=${h} frame`).toBe(true));
    }
  });

  it("treats an imported horizontal line as something to clear, the highest thing under the note", () => {
    const line = { id: "figmark-1", kind: "line", x1: 1.4, y1: 30, x2: 3.0, y2: 30 } as never;
    const caps = barCaps(BAR, [line]);
    expect(capOver(note(2.2, 31, "Stage 1"), caps)).toBe(30);
    expect(capOver(note(2.2, 29, "Stage 1"), caps)).toBe(25); // under the line: the bar's cap
    expect(capOver(note(3.4, 31, "Stage 1"), caps)).toBeNull(); // beside the line
  });

  it("finds the cap of the bar the anchor stands in", () => {
    const caps = barCaps(BAR);
    expect(caps).toHaveLength(6);
    expect(capOver(note(2.0, 28), caps)).toBe(27); // slot 2, middle bar: 23 + 4
    expect(capOver(note(0.97, 20), caps)).toBe(18); // slot 1, middle bar
    expect(capOver(note(0.97, 17), caps)).toBeNull(); // under the cap: not over it
  });

  it("leaves every other note alone", () => {
    const caps = barCaps(BAR);
    expect(capOver(note(2.0, 28, "b", { anchor: "page" }), caps)).toBeNull();
    expect(capOver(note(2.0, 28, "(c)(c)(c)(c)"), caps)).toBeNull(); // text, not a letter
    expect(capOver(note(2.0, 28, "b", { corner: "cc" }), caps)).toBeNull();
    expect(capOver(note(2.0, 28, "b", { id: "mine" }), caps)).toBeNull();
    expect(capOver(note(1.5, 28), caps)).toBeNull(); // between the groups
    expect(barCaps({ ...BAR, mode: "strip" } as unknown as StatDrawData)).toEqual([]);
  });
});

describe("imported black follows the ink on a dark stage, on the screen only", () => {
  it("recolours a black shape and a black note, keeps light and user objects", () => {
    const s = { id: "figmark-1", stroke: "#000000", kind: "line" } as never;
    expect(inkedShape(s, true, "#e6e6e6").stroke).toBe("#e6e6e6");
    expect(inkedShape(s, false, "#222222")).toBe(s);
    expect(inkedShape({ ...(s as object), id: "mine" } as never, true, "#e6e6e6")).toEqual({ ...(s as object), id: "mine" });
    const n = note(1, 1, "x", { look: { color: "#000000" } as never });
    expect(inkedNote(n, true, "#e6e6e6").look?.color).toBe("#e6e6e6");
    expect(inkedNote(n, false, "#e6e6e6")).toBe(n);
    expect(inkedNote(note(1, 1, "x", { look: { color: "#ff0000" } as never }), true, "#e6e6e6").look?.color).toBe("#ff0000");
  });
});
