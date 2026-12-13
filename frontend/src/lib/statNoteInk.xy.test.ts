// An imported note or shape Origin drew in black follows the ink on a dark X-Y plot (screen only); a light plot and anything else are left as they were.
import { describe, expect, it } from "vitest";

import { inkedNotes, inkedShapes } from "./statNoteInk";
import type { Annotation, Shape } from "./types";

const INK = "#eef0f6";
const note = (id: string, color?: string): Annotation => ({ id, x: 1, y: 1, text: "a", anchor: "data", ...(color ? { look: { color } } : {}) }) as Annotation;
const shape = (id: string, stroke: string): Shape => ({ id, kind: "line", x1: 0, y1: 0, x2: 1, y2: 1, stroke }) as unknown as Shape;

describe("imported black on the X-Y plot", () => {
  it("is the ink on a dark plot", () => {
    const [n] = inkedNotes([note("figann-1-0", "#000000")], true, INK);
    expect(n!.look?.color).toBe(INK);
    expect(inkedShapes([shape("figmark-1-0", "#000000")], true, INK)![0]!.stroke).toBe(INK);
  });
  it("keeps a colour that reads, a note of the user's own and a light plot", () => {
    const list = [note("figann-1-0", "#d03030"), note("mine", "#000000")];
    expect(inkedNotes(list, true, INK)).toBe(list);
    const black = [note("figann-1-1", "#000000")];
    expect(inkedNotes(black, false, INK)).toBe(black);
    const marks = [shape("figmark-1-0", "#000000")];
    expect(inkedShapes(marks, false, INK)).toBe(marks);
    expect(inkedShapes(undefined, true, INK)).toBeUndefined();
  });
});

describe("an imported ellipse with no fill (Graph54 'Current Limited')", () => {
  const ellipse = (fill: string): Shape => ({ id: "figmark-1-1", kind: "ellipse", x1: 0, y1: 0, x2: 1, y2: 1, stroke: "#000000", fill }) as unknown as Shape;
  it("keeps a fully transparent black fill transparent on a dark plot: it must not cover the note under it", () => {
    const [e] = inkedShapes([ellipse("#00000000")], true, INK)!;
    expect(e!.stroke).toBe(INK); // the outline still follows the ink
    expect(e!.fill).toBe(`${INK}00`); // alpha 0: nothing is painted
  });
  it("keeps a partly transparent black fill's alpha on the ink", () => {
    expect(inkedShapes([ellipse("#00000080")], true, INK)![0]!.fill).toBe(`${INK}80`);
  });
});

describe("a note with its own face (F-1003)", () => {
  it("keeps its colour on a dark plot, as Origin drew it on its white box, and a line-only frame is still inked", () => {
    const faced = { ...note("figann-1-0", "#404040"), frame: { fill: "#FFFFFF" } } as Annotation;
    expect(inkedNotes([faced], true, INK)[0]).toBe(faced);
    const bare = { ...note("figann-1-1", "#000000"), frame: { stroke: "#000000", fill: "none" } } as Annotation;
    expect(inkedNotes([bare], true, INK)[0]!.look?.color).toBe(INK);
  });
});

describe("the plugins ink on a dark plot", () => {
  it("annotationPlugin and shapePlugins take `dark`", async () => {
    const { annotationPlugin } = await import("./uplotAnnotations");
    const { shapePlugins } = await import("./uplotShapePlugins");
    expect(typeof annotationPlugin([note("figann-1-0", "#000000")], INK, "11px mono", { dark: true }).hooks.draw).toBe("function");
    expect(shapePlugins({ shapes: [shape("figmark-1-0", "#000000")] }, { ink: INK, accent: "#a0f", pointer: false, font: "11px mono", dark: true }).length).toBe(1);
  });
  it("a curved arrow gets the many-point plugin as well (F-1006: the Stat stage drew it as an ellipse)", async () => {
    const { shapePlugins } = await import("./uplotShapePlugins");
    const curve = { ...shape("figmark-1-1", "#404040"), kind: "curve", pts: [[0, 0], [1, 1], [2, 1]] } as unknown as Shape;
    expect(shapePlugins({ shapes: [curve] }, { ink: INK, accent: "#a0f", pointer: false, font: "11px mono" }).length).toBe(1);
    expect(shapePlugins({ shapes: [curve, shape("figmark-1-0", "#000000")] }, { ink: INK, accent: "#a0f", pointer: false, font: "11px mono" }).length).toBe(2);
  });
});
