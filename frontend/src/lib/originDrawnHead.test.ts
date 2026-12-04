// An Origin arrow with a head at BOTH ends (`drawn_shapes[].head: "both"`, plan item 56) is drawn with both heads, in the
// file's point order; one without is the arrow it always was, with no `look` at all.
import { describe, expect, it } from "vitest";

import { originDataMarkShapes } from "./originDataMarks";
import { headEnds } from "./shapeStyle";
import type { OriginFigure } from "./types";

const fig = (shapes: NonNullable<OriginFigure["drawn_shapes"]>) => ({ drawn_shapes: shapes }) as unknown as OriginFigure;

describe("a double-headed Origin arrow", () => {
  it("is an arrow with both heads", () => {
    const [s] = originDataMarkShapes([], fig([{ kind: "arrow", x1: 1, y1: 2, x2: 3, y2: 4, head: "both", width: 1.5 }]), "k");
    expect(s).toMatchObject({ kind: "arrow", x1: 1, y1: 2, x2: 3, y2: 4, look: { hd: "se" }, originWidth: 1.5 });
    expect(s).not.toHaveProperty("head");
    expect(headEnds(s!)).toEqual({ start: true, end: true });
  });
  it("a single-headed arrow carries no look", () => {
    const [s] = originDataMarkShapes([], fig([{ kind: "arrow", x1: 1, y1: 2, x2: 3, y2: 4 }]), "k");
    expect(s).not.toHaveProperty("look");
    expect(headEnds(s!)).toEqual({ start: false, end: true });
  });
  it("a dimension line with cross bars keeps its bar head shape, and nothing else changes", () => {
    const [s] = originDataMarkShapes([], fig([{ kind: "line", x1: 1, y1: 2, x2: 3, y2: 2, look: { hd: "se", hk: "bar" } }]), "k");
    expect(s).toMatchObject({ kind: "line", look: { hd: "se", hk: "bar" } });
    expect(headEnds(s!)).toEqual({ start: true, end: true });
  });
});
