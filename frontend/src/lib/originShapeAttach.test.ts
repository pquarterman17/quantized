// F-1215 on the screen: an imported arrow follows its fixed-size note; the data end and arrows of no note stay.
import { describe, expect, it } from "vitest";

import { attachedShapes } from "./originShapeAttach";
import type { Annotation, Shape } from "./types";

const note: Annotation = { id: "figann-k-0-0", x: 0, y: 0, text: "Max = 1", corner: true, look: { pt: 40, fw: 400, tk: 40 } }; // 1.0 ratio: 11 px text
const arrow = (x1: number, y1: number, x2: number, y2: number, extra: Partial<Shape> = {}): Shape => ({ id: "s", kind: "arrow", x1, y1, x2, y2, originWidth: 1, ...extra }) as Shape;

// canvas px = data units; a 11 px note whose Origin-size box (pt 40 over a 400 wide frame on a 400 px plot = 40 px) was 40 px high per line
const u = {
  bbox: { left: 0, top: 0, width: 400, height: 300 }, scales: { y: {} },
  ctx: { font: "", measureText: (t: string) => ({ width: t.length * 5 }) },
  valToPos: (v: number) => v, posToVal: (p: number) => p,
} as never;

describe("attachedShapes", () => {
  it("is nothing without an Origin note or an imported arrow", () => {
    expect(attachedShapes([arrow(0, 0, 1, 1)], [], "11px sans-serif")).toBeNull();
    expect(attachedShapes([{ ...arrow(0, 0, 1, 1), originWidth: undefined }], [note], "11px sans-serif")).toBeNull();
  });

  it("moves the end on the original box to the new box and leaves the data end and other arrows alone", () => {
    const shapes = [arrow(120, 50, 300, 200), arrow(500, 500, 450, 450)];
    const r = attachedShapes(shapes, [note], "11px sans-serif")!;
    (r.plugin.hooks!.draw as (u: unknown) => void)(u);
    expect([r.shapes[0].x2, r.shapes[0].y2]).toEqual([300, 200]);
    expect(r.shapes[0].x1).toBeLessThan(120); // pulled to the smaller box
    expect([r.shapes[1].x1, r.shapes[1].y1]).toEqual([500, 500]);
    expect(shapes[0].x1).toBe(120); // the source is never rewritten
  });
});
