import { describe, expect, it } from "vitest";

import { noteOnAxis, shapeOnAxis, statAxisMap } from "./statNotePin";
import type { Annotation, Shape } from "./types";

describe("a page panel's notes written on the layer's own x axis", () => {
  it("keep the same share of the plot's width on the slot axis (three violins grouped inside one category: 0.5 to 1.5 over 0.5 to 3.5)", () => {
    const at = statAxisMap([0.5, 1.5], [0.5, 3.5])!;
    expect(at(0.5)).toBe(0.5);
    expect(at(1)).toBe(2); // the middle of the plot stays the middle
    expect(at(0.9210166400729427)).toBeCloseTo(0.5 + 0.4210166400729427 * 3, 9); // the soil deep caption's corner, 0.42 of the way across
    expect(at(1.5)).toBe(3.5);
  });

  it("leave the objects alone when the layer's axis is the slot axis, or says nothing usable", () => {
    expect(statAxisMap([0.5, 3.5], [0.5, 3.5])).toBeNull();
    expect(statAxisMap(undefined, [0.5, 3.5])).toBeNull();
    expect(statAxisMap([1, 1], [0.5, 3.5])).toBeNull(); // no width
    expect(statAxisMap([NaN, 2], [0.5, 3.5])).toBeNull();
  });

  it("move a note's x and a shape's every x, and only x", () => {
    const at = statAxisMap([0.5, 1.5], [0.5, 3.5])!;
    const note = { id: "n", text: "soil deep", x: 1, y: -0.07, corner: true } as unknown as Annotation;
    expect(noteOnAxis(note, at)).toMatchObject({ x: 2, y: -0.07, text: "soil deep" });
    const shape = { id: "s", kind: "arrow", x1: 0.5, y1: 1, x2: 1.5, y2: 2, x3: 1, y3: 3, pts: [[0.5, 1], [1, 2]] } as unknown as Shape;
    expect(shapeOnAxis(shape, at)).toMatchObject({ x1: 0.5, x2: 3.5, x3: 2, y1: 1, y2: 2, y3: 3, pts: [[0.5, 1], [2, 2]] });
  });
});
