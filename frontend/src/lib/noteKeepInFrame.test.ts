// An imported note over its frame's edge is drawn moved back inside; the cases are the export's too
// (tests/fixtures/wire/note_in_frame.json; tests/test_figure_note_frame.py reads the same ones).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { annotationBox, annotationLayout } from "./annotationGeometry";
import { keepInFrame, NOTE_PAD_PX } from "./noteKeepInFrame";
import type { Annotation } from "./types";

interface Case { name: string; box: number[]; frame: number[]; px: number; expect: number[] | null }
const FX: { pad: number; cases: Case[] } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/note_in_frame.json"), "utf-8"));
const rect = (v: number[]) => ({ left: v[0], top: v[1], width: v[2], height: v[3] });

describe("keepInFrame: the shared wire cases", () => {
  it("reads the pad the fixture was made with", () => expect(NOTE_PAD_PX).toBe(FX.pad));
  for (const c of FX.cases) {
    it(c.name, () => {
      const got = keepInFrame(rect(c.box), rect(c.frame), c.px);
      if (c.expect === null) expect(got).toBeNull();
      else {
        expect(got).not.toBeNull();
        [got!.dx, got!.dy, got!.k].forEach((v, i) => expect(v).toBeCloseTo(c.expect![i], 6));
      }
    });
  }
});

// A canvas stub that measures every character as 7 px wide.
const ctx = { font: "", canvas: { width: 300, height: 120 }, measureText: (s: string) => ({ width: 7 * s.length }) };
const u = (bottomY: number) => ({
  ctx, bbox: { left: 0, top: 0, width: 300, height: 100 }, scales: { x: {}, y: {} },
  valToPos: (v: number, key: string) => (key === "x" ? v : bottomY),
}) as unknown as Parameters<typeof annotationLayout>[0];
const note = (id: string): Annotation => ({ id, x: 10, y: 0, text: "30 nm As deposited", corner: true } as Annotation);

describe("annotationLayout: an imported corner note over the frame edge", () => {
  it("is drawn inside the frame (the saved place is not touched)", () => {
    const a = note("figann-x-0-0");
    const l = annotationLayout(u(92), a, "12px monospace")!;
    expect(l.py + 12 * 1.3).toBeLessThanOrEqual(100 - NOTE_PAD_PX + 0.01);
    expect(a.y).toBe(0);
  });
  it("a note of the user, or one whose corner is off the frame, stays", () => {
    expect(annotationLayout(u(92), note("n1"), "12px monospace")!.py).toBe(92);
    expect(annotationLayout(u(130), note("figann-x-0-0"), "12px monospace")!.py).toBe(130);
  });
  it("a note that fits is the very same layout", () => {
    expect(annotationLayout(u(10), note("figann-x-0-0"), "12px monospace")!.py).toBe(10);
  });
});

describe("annotationLayout among the plot's other notes", () => {
  it("two notes that leave one legend for the same side do not meet", () => {
    // a legend over the right part of the frame, taller than wide: its left side is the nearest way out
    const at = (left: number, top: number, width: number, height: number) => ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) });
    const root = { parentElement: { parentElement: { querySelectorAll: () => [at(200, 0, 90, 98)] } } };
    const plot = { ...u(0), root, over: at(0, 0, 300, 100) } as unknown as Parameters<typeof annotationLayout>[0];
    const notes = [["Ru", 230], ["Py", 215]].map(([text, x], i) => ({ id: `figann-x-0-${i}`, x, y: 0, text, corner: true }) as Annotation);
    const [ru, py] = notes.map((n) => annotationLayout(plot, n, "12px monospace", notes)!.px);
    expect(ru + 14).toBeLessThanOrEqual(200);
    expect(py + 14).toBeLessThanOrEqual(ru);
  });
  it("a note the import pulled inside stands beside a note it lies on; notes Origin put there stay", () => {
    const plot = u(20);
    const pair = (pulled: boolean) => ([["SiO2", 60], ["(h)", 75]] as const).map(([text, x], i) =>
      ({ id: `figann-x-0-${i}`, x, y: 0, text, corner: true, ...(pulled && i === 1 ? { look: { pulled: true } } : {}) }) as Annotation);
    const at = (notes: Annotation[]) => notes.map((n) => annotationLayout(plot, n, "12px monospace", notes)!);
    expect(at(pair(false)).map((l) => l.px)).toEqual([60, 75]);
    const [sio, h] = at(pair(true));
    expect(sio.px).toBe(60);
    const [a, b] = [annotationBox(sio), annotationBox(h)];
    expect(b.left >= a.left + a.width || a.left >= b.left + b.width || b.top >= a.top + a.height || a.top >= b.top + b.height).toBe(true);
  });
  it("the same note twice on one spot stays one: over a legend edge, and over the frame's edge", () => {
    const at = (left: number, top: number, width: number, height: number) => ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) });
    const root = { parentElement: { parentElement: { querySelectorAll: () => [at(230, 0, 70, 98)] } } };
    for (const [y, x] of [[0, 290], [92, 40]] as const) {
      const plot = { ...u(y), root, over: at(0, 0, 300, 100) } as unknown as Parameters<typeof annotationLayout>[0];
      const notes = [0, 1].map((i) => ({ id: `figann-x-0-${i}`, x, y: 0, text: "(a)", corner: true }) as Annotation);
      const [one, two] = notes.map((n) => annotationLayout(plot, n, "12px monospace", notes)!);
      expect([two.px, two.py]).toEqual([one.px, one.py]);
    }
  });
});

import { settleBox } from "./noteKeepInFrame";

describe("settleBox: a moved note never lands on a legend or another note (shared wire cases)", () => {
  const S = (FX as unknown as { settle: { name: string; box: number[]; frame: number[]; obstacles: number[][]; expect: number[] | null }[] }).settle;
  for (const c of S) {
    it(c.name, () => {
      const got = settleBox(rect(c.box), rect(c.frame), c.obstacles.map(rect));
      if (c.expect === null) expect(got).toBeNull();
      else expect([got!.left, got!.top]).toEqual(c.expect);
    });
  }
});

describe("a note whose corner stands just outside the frame line", () => {
  it("is moved in, as a note whose corner stands on it", () => {
    const edge = { left: 100, top: 50, width: 400, height: 300 };
    const out = keepInFrame({ left: 97, top: 60, width: 30, height: 14 }, edge, 14);
    expect(out && out.dx).toBeGreaterThan(0);
    expect(keepInFrame({ left: 60, top: 60, width: 30, height: 14 }, edge, 14)).toBeNull(); // well outside: left alone
  });
});
