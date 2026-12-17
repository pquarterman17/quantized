import { describe, expect, it } from "vitest";

import { aboveAxisRoom, type NoteRoomArgs } from "./noteRoom";
import type { Annotation } from "./types";

// Catchment A `Graph1`: the yellow title stands at y 231.9 over a frame that ends at 210.
const title = (o: Partial<Annotation> = {}): Annotation =>
  ({ id: "figann-x-0", text: "Long Term Mean Monthly Precipitation - Station A", x: 0.8, y: 231.9, corner: true, ...o }) as Annotation;
const args = (o: Partial<NoteRoomArgs> = {}): NoteRoomArgs => ({ annotations: [title()], vertical: [0, 210], skip: false, width: 1318, height: 815, baseFont: "11px sans-serif", ...o });

describe("room above the plot for an Origin note that hangs over the frame", () => {
  it("is reserved for a title above the top edge, in proportion to how far above it stands", () => {
    const near = aboveAxisRoom(args());
    expect(near).toBeGreaterThan(30);
    expect(aboveAxisRoom(args({ annotations: [title({ y: 250 })] }))).toBeGreaterThan(near);
  });

  it("is nothing for a note inside or below the plot, an app note, a page note or a scale with no estimate", () => {
    expect(aboveAxisRoom(args({ annotations: [title({ y: 100 })] }))).toBe(0);
    expect(aboveAxisRoom(args({ annotations: [title({ y: -5 })] }))).toBe(0);
    expect(aboveAxisRoom(args({ annotations: [title({ id: "ann-1" })] }))).toBe(0);
    expect(aboveAxisRoom(args({ annotations: [title({ anchor: "page" })] }))).toBe(0);
    expect(aboveAxisRoom(args({ skip: true }))).toBe(0);
    expect(aboveAxisRoom(args({ vertical: null }))).toBe(0);
  });

  it("leaves no blank band once a zoom or an auto-scale puts the title far off the view", () => {
    expect(aboveAxisRoom(args({ vertical: [80, 160] }))).toBe(0);
    expect(aboveAxisRoom(args({ vertical: [0, 120] }))).toBe(0);
  });
});
