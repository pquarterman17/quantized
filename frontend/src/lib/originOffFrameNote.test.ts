import { describe, expect, it } from "vitest";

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
