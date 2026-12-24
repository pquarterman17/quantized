import { describe, expect, it } from "vitest";

import { noteLookWire } from "./noteLookWire";
import { originFigureAnnotations } from "./originFigureSelection";
import type { OriginFigure } from "./types";

const fig = (marks: NonNullable<OriginFigure["annotation_marks"]>): OriginFigure =>
  ({ name: "G", x_from: 0, x_to: 10, y_from: 100, y_to: 200, annotation_marks: marks }) as unknown as OriginFigure;

describe("a note the file proves outside the frame (F-1150)", () => {
  it("stands where Origin put it", () => {
    const [a] = originFigureAnnotations([fig([{ text: "Caption", x: 2.5, y: 95, off_frame: true }])], "k");
    expect([a.x, a.y]).toEqual([2.5, 95]);
  });

  it("is pulled back inside when the file does not prove it (a direct-frame mark)", () => {
    const [a] = originFigureAnnotations([fig([{ text: "Caption", x: 2.5, y: 95 }])], "k");
    expect(a.y).toBeGreaterThan(100);
  });
});

describe("a note the import pulls inside its frame says so", () => {
  it("is marked on the store note, and on the export request", () => {
    const layer = { x_from: 0, x_to: 10, y_from: 0, y_to: 100, annotation_marks: [{ text: "out", x: 12, y: 50 }, { text: "in", x: 5, y: 50 }] };
    const notes = originFigureAnnotations([layer as unknown as OriginFigure], "k");
    expect(notes.map((n) => n.look?.pulled)).toEqual([true, undefined]);
    expect(noteLookWire(notes[0].look).pulled).toBe(true);
    expect("pulled" in noteLookWire(notes[1].look)).toBe(false);
  });
});
