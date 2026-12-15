import { describe, expect, it } from "vitest";

import type { Annotation } from "../../lib/types";
import type { NoteFrame } from "./statNoteFrame";
import { keepInside } from "./statNoteKeepInside";

// a frame whose value axis runs 0 (the canvas top) to 100 (its bottom) in px: y px = y value
const frame = { yPx: (v: number) => v, yVal: (px: number) => px } as unknown as NoteFrame;
const note = (o: Partial<Annotation>): Annotation => ({ id: "n", text: "soil deep", x: 1, y: 0, ...o }) as Annotation;

describe("a note under the axis is never cut off by the canvas edge (soil deep's x title)", () => {
  it("a corner note hangs from its y: the lowest it may stand leaves its own line on the canvas", () => {
    const n = keepInside(note({ y: 99, corner: true }), frame, 100, 12);
    expect(n.y).toBeLessThanOrEqual(100 - 2 - 12 * 1.25);
    expect(n.y).toBeGreaterThan(70); // moved up only as far as it must
  });

  it("each line of a taller note needs its room", () => {
    const one = keepInside(note({ y: 99, corner: true }), frame, 100, 12).y;
    const two = keepInside(note({ y: 99, corner: true, text: "a\nb" }), frame, 100, 12).y;
    expect(two).toBeLessThan(one);
  });

  it("a note that fits stays where it is, whatever its anchor", () => {
    for (const corner of [true, "cc", "bc", "tc"] as const) expect(keepInside(note({ y: 20, corner }), frame, 100, 12).y).toBe(20);
  });

  it("a bottom-anchored note may stand on the canvas edge, a centred one half a line off it", () => {
    expect(keepInside(note({ y: 120, corner: "bc" }), frame, 100, 12).y).toBe(98);
    expect(keepInside(note({ y: 120, corner: "cc" }), frame, 100, 12).y).toBeCloseTo(100 - 2 - 12 * 0.75);
  });
});
