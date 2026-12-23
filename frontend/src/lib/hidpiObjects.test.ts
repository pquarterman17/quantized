// Shapes, measures and notes are sized in CSS px: on a denser screen every length is drawn times the plot's pixel ratio, so a note, a line
// or a handle is the same size at 100, 125, 150 and 200 % (the export draws at 100 %: they agree at every ratio).
import { describe, expect, it } from "vitest";

import { drawOneShape, scaledShapeStyle, type ResolvedShapeStyle } from "./shapeDraw";
import { drawMeasureShape } from "./uplotMeasureShapes";
import type { Shape } from "./types";

const STYLE: ResolvedShapeStyle = { stroke: "#fff", fill: "transparent", opacity: 1, width: 2, dash: [4, 3] };

/** A canvas context that records what it was told (lineWidth, dash, font, the tip of a drawn path). */
function recorder() {
  const log = { widths: [] as number[], dashes: [] as number[][], fonts: [] as string[], arcs: [] as number[], pts: [] as [number, number][] };
  const ctx = new Proxy({} as Record<string, unknown>, {
    set(_t, k, v) {
      if (k === "lineWidth") log.widths.push(v as number);
      if (k === "font") log.fonts.push(v as string);
      return true;
    },
    get(_t, k) {
      if (k === "setLineDash") return (d: number[]) => log.dashes.push(d);
      if (k === "arc") return (_x: number, _y: number, r: number) => log.arcs.push(r);
      if (k === "lineTo" || k === "moveTo") return (x: number, y: number) => log.pts.push([x, y]);
      if (k === "measureText") return (t: string) => ({ width: t.length * 6, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      return () => undefined;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

describe("a shape's style at a pixel ratio", () => {
  it("is unchanged at 1 and every length is multiplied by the ratio otherwise", () => {
    expect(scaledShapeStyle(STYLE, 1)).toBe(STYLE);
    const s = scaledShapeStyle({ ...STYLE, heads: { start: false, end: true, len: 8, wid: 6, open: false } }, 2);
    expect([s.width, s.dash, s.heads?.len, s.heads?.wid, s.unit]).toEqual([4, [8, 6], 16, 12, 2]);
  });

  it("draws the default arrow head at twice the size on a 2x screen (the line width with it)", () => {
    const at = (k: number) => {
      const { ctx, log } = recorder();
      drawOneShape(ctx, "arrow", { x1: 0, y1: 100, x2: 100, y2: 100 }, scaledShapeStyle(STYLE, k));
      const head = log.pts.slice(2); // after the shaft's two points
      return { head: Math.max(...head.map(([x]) => 100 - x)), width: log.widths[0], dash: log.dashes[0] };
    };
    const one = at(1), two = at(2);
    expect(two.width).toBe(one.width! * 2);
    expect(two.dash).toEqual(one.dash!.map((d) => d * 2));
    expect(two.head).toBeCloseTo(one.head * 2, 0); // (8 + 2w) CSS px of shaft, times k
  });
});

describe("a measure at a pixel ratio", () => {
  const shape = { id: "m", kind: "distance", x1: 0, y1: 0, x2: 1, y2: 1 } as Shape;
  const draw = (ratio: number) => {
    const { ctx, log } = recorder();
    const u = { pxRatio: ratio, valToPos: (v: number) => v * 50, scales: {} } as never;
    drawMeasureShape(u, ctx, shape, { x1: 10, y1: 10, x2: 110, y2: 60 }, { stroke: "#fff", opacity: 1, width: 1.5, dash: [] }, "11px Arimo");
    return log;
  };
  it("draws its label, line and end dots in CSS px", () => {
    const one = draw(1), two = draw(2);
    expect(one.fonts[0]).toBe("11px Arimo");
    expect(two.fonts[0]).toBe("22px Arimo");
    expect(two.widths[0]).toBe(one.widths[0]! * 2);
    expect(two.arcs[0]).toBe(one.arcs[0]! * 2);
  });
});
