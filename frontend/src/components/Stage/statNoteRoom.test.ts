// A page's caption above a statistics plot's frame gets its own room, so it is painted on the canvas and not above it.
import { describe, expect, it } from "vitest";

import type { Annotation } from "../../lib/types";
import type { NoteFrame } from "./statNoteFrame";
import { keepInside } from "./statNoteKeepInside";
import { noteRoom, withNoteHeads } from "./statNoteRoom";
import { plotRect, type StatDrawData } from "./statRender";

const bar = (lim: [number, number] | null = [0.95, 1.05]) =>
  ({
    mode: "bar",
    data: { groups: [{ label: "a", series: [{ value: 1, err: null, n: 1 }] }], seriesLabels: ["s"] },
    axes: lim && { x: { scale: "linear", lim: null, reversed: false }, y: { scale: "linear", lim, reversed: false } },
  }) as unknown as StatDrawData;

const note = (over: Partial<Annotation> = {}): Annotation => ({ id: "figann-1", x: 0.7, y: 1.059, corner: true, text: "A title", ...over }) as Annotation;

describe("statNoteRoom", () => {
  it.each([[850, 560], [850, 300]])("keeps a caption above the frame on a %i x %i canvas", (w, h) => {
    const data = withNoteHeads(bar(), [note()])!;
    const rect = plotRect(w, h, data);
    expect(rect.y).toBeGreaterThan(plotRect(w, h, bar()).y);
    const top = rect.y - ((1.059 - 1.05) / 0.1) * rect.h; // the caption's top edge on the canvas
    expect(top).toBeGreaterThanOrEqual(0);
  });

  it("makes no room for a note inside the frame, a user's own note, or a range it does not know", () => {
    expect(noteRoom(withNoteHeads(bar(), [note({ y: 1.0 })]), 500, 12, 20)).toBe(0);
    expect(withNoteHeads(bar(), [note({ id: "mine" })])).not.toHaveProperty("noteHeads");
    const box = { ...bar(null), mode: "box", boxes: [] } as unknown as StatDrawData; // autoscaled, not a bar
    expect(noteRoom(withNoteHeads(box, [note()]), 500, 12, 20)).toBe(0);
  });

  it("lifts a caption clear of the frame's line on a plot too short for the page's own gap", () => {
    const data = withNoteHeads(bar(), [note()])!;
    const rect = plotRect(850, 260, data);
    expect(rect.y).toBeGreaterThanOrEqual(Math.ceil(15 * 1.25));
    const yPx = (v: number) => rect.y + ((1.05 - v) / 0.1) * rect.h;
    const frame = { rect, yPx, yVal: (p: number) => 1.05 - ((p - rect.y) / rect.h) * 0.1 } as unknown as NoteFrame;
    const moved = keepInside(note(), frame, 260, 15);
    expect(yPx(moved.y) + 15 * 1.25).toBeLessThan(rect.y);
    expect(yPx(moved.y)).toBeGreaterThanOrEqual(0);
    expect(keepInside(note({ y: 1.0 }), frame, 260, 15).y).toBe(1.0);
  });

  it("never takes more than a share of the plot", () => {
    expect(noteRoom(withNoteHeads(bar(), [note({ y: 3 })]), 500, 12, 20)).toBe(150);
  });
});
