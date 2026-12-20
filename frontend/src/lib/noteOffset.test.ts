// A note whose text stands off its dot: the layout, the leader, and the round trip through a saved project (look kept whole).
import { describe, expect, it } from "vitest";

import { annotationBox, annotationLayout } from "./annotationGeometry";
import { leaderPath, noteLeader } from "./noteLeader";
import { noteOffsetEm } from "./noteOffset";
import { sanitizeAnnotations } from "./plotviewDecor";
import { noteLookWire } from "./noteLookWire";
import type { Annotation } from "./types";

const u = {
  valToPos: (v: number, s: string) => (s === "x" ? v : 100 - v),
  ctx: { font: "", canvas: { width: 200, height: 200 }, measureText: (t: string) => ({ width: t.length * 6 }) },
  bbox: { left: 0, top: 0, width: 200, height: 200 },
  scales: { x: {}, y: {} },
} as unknown as Parameters<typeof annotationLayout>[0];

const note = (look?: Annotation["look"]): Annotation => ({ id: "n", x: 50, y: 30, text: "1234.5", ...(look ? { look } : {}) });

describe("a note with an offset", () => {
  it("draws exactly as before without the field", () => {
    const l = annotationLayout(u, note(), "10px mono")!;
    expect([l.tx, l.ty, l.align]).toEqual([56, 68, "left"]); // dot (50, 70): 6 px right, 2 up
    expect(noteLeader(l, note())).toBeNull();
  });

  it("puts the text's pivot at the dot plus the offset, in em of the note's own font", () => {
    const a = note({ dx: 2, dy: 3 }); // 10 px font: 20 px right, 30 px up
    const l = annotationLayout(u, a, "10px mono")!;
    expect([l.tx, l.ty]).toEqual([70, 40]);
    const big = annotationLayout(u, { ...a, size: 20 }, "10px mono")!;
    expect([big.tx, big.ty]).toEqual([90, 10]); // the offset scales with the text
  });

  it("joins dot and text by a leader once they are apart, straight or with one elbow", () => {
    const l = annotationLayout(u, note({ dx: 2, dy: 3 }), "10px mono")!;
    const path = noteLeader(l, note({ dx: 2, dy: 3 }))!;
    expect(path[0]).toEqual({ x: 50, y: 70 });
    expect(path.length).toBe(3); // the text is beside, not above, the dot: an elbow
    const turned = annotationLayout(u, note({ dx: 0.4, dy: 4, rot: 90 }), "10px mono")!;
    const straight = noteLeader(turned, note({ dx: 0.4, dy: 4, rot: 90 }))!;
    expect(straight.length).toBe(2);
    expect(straight[1]!.x).toBe(50);
    expect(annotationBox(turned).left).toBe(turned.tx);
  });

  it("has no leader while the text is beside its dot", () => {
    expect(leaderPath({ x: 50, y: 70 }, { x0: 44, y0: 50, x1: 60, y1: 66 })).toBeNull();
  });

  it("survives a saved project: the look is kept whole, and an offset out of range is ignored", () => {
    const saved = JSON.parse(JSON.stringify([note({ rot: 90, dx: 0.36, dy: 4.5, auto: -61.2 })]));
    const [back] = sanitizeAnnotations(saved);
    expect(back!.look).toEqual({ rot: 90, dx: 0.36, dy: 4.5, auto: -61.2 });
    expect(noteOffsetEm(back!.look)).toEqual({ dx: 0.36, dy: 4.5 });
    expect(noteLookWire(back!.look)).toEqual({ rotate: 90, dx: 0.36, dy: 4.5, auto: -61.2 });
    expect(noteOffsetEm({ dx: 9999 })).toBeNull();
  });
});
