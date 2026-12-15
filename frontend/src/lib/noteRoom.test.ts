import { describe, expect, it } from "vitest";

import { belowAxisRoom, type NoteRoomArgs } from "./noteRoom";
import type { Annotation } from "./types";

const caption = (o: Partial<Annotation> = {}): Annotation =>
  ({ id: "figann-x-0", text: "Changes in NPV (%)", x: -0.009, y: -0.0689, corner: true, look: { pt: 22, fw: 515.16 }, ...o }) as Annotation;
const args = (o: Partial<NoteRoomArgs> = {}): NoteRoomArgs => ({ annotations: [caption({ y: -0.114 * 5 + 0.5 })], vertical: [0.5, 5.5], skip: false, width: 1318, height: 815, baseFont: "11px sans-serif", ...o });

describe("room under the plot for an Origin note that hangs below the axis (TEA Graph9's caption)", () => {
  it("is reserved for a note below the plot's bottom edge: its overhang and its lines, less the band the axis already owns", () => {
    const room = belowAxisRoom(args());
    expect(room).toBeGreaterThan(40); // the caption is 22 pt of a 515 pt frame on a 1250 px plot: about 53 px of text
    expect(room).toBeLessThan(815 * 0.4);
  });

  it("grows with the note's lines and with how far down it stands", () => {
    const one = belowAxisRoom(args());
    expect(belowAxisRoom(args({ annotations: [caption({ y: -0.114 * 5 + 0.5, text: "a\nb" })] }))).toBeGreaterThan(one);
    expect(belowAxisRoom(args({ annotations: [caption({ y: -0.3 * 5 + 0.5 })] }))).toBeGreaterThan(one);
  });

  it("is nothing for a plot with no such note: inside the plot, above it, a page note, an app note, no limits", () => {
    expect(belowAxisRoom(args({ annotations: [caption({ y: 3 })] }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: [caption({ y: 9 })] }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: [caption({ anchor: "page" })] }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: [caption({ id: "ann-1" })] }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: [caption({ corner: undefined })] }))).toBe(0);
    expect(belowAxisRoom(args({ vertical: null }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: [] }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: undefined }))).toBe(0);
  });

  it("is nothing on a log or reversed scale (no estimate), and never more than 40 % of the canvas", () => {
    expect(belowAxisRoom(args({ skip: true }))).toBe(0);
    expect(belowAxisRoom(args({ annotations: [caption({ y: -50 })] }))).toBe(Math.floor(815 * 0.4));
  });
});
