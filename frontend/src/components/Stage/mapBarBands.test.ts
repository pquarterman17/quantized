import { describe, expect, it } from "vitest";

import { resolveContours } from "../../lib/mapLookContour";
import { bandTicks, barBands, paintBands } from "./mapBarBands";
import { bandColours } from "./mapContourPaint";

const spec = resolveContours({ kind: "filled", levels: { mode: "list", list: [2, 4, 6] } }, { count: 5, scale: "linear" }, 0, 10, false);
const ctxOf = { cmap: "gray" as const, lo: 0, hi: 10, logZ: false, paint: null };

describe("the colour bar of a filled kind", () => {
  it("has a band per fill band, the two end bands included, each in its middle's colour", () => {
    const colours = bandColours(spec!, ctxOf);
    expect(colours).toHaveLength(4);
    expect(colours.map((c) => c?.[0])).toEqual([26, 77, 128, 204]);
    expect(spec?.fill).toEqual([0, 2, 4, 6, 10]);
  });

  it("paints each band over its own stretch of the bar", () => {
    const b = barBands(spec!, bandColours(spec!, ctxOf))!;
    const rects: number[][] = [];
    const ctx = { fillStyle: "", fillRect: (...r: number[]) => rects.push(r) } as unknown as CanvasRenderingContext2D;
    paintBands(ctx, b, 0, 10, false, (f0, f1) => [0, 100 - f1 * 100, 10, (f1 - f0) * 100]);
    expect(rects.map((r) => r.map((v) => Math.round(v)))).toEqual([[0, 80, 10, 20], [0, 60, 10, 20], [0, 40, 10, 20], [0, 0, 10, 40]]);
  });

  it("a typed colour range cuts the bands: those past it are left out, the rest clipped", () => {
    const b = barBands(spec!, bandColours(spec!, { ...ctxOf, lo: 3, hi: 5 }))!;
    const rects: number[][] = [];
    const ctx = { fillStyle: "", fillRect: (...r: number[]) => rects.push(r) } as unknown as CanvasRenderingContext2D;
    paintBands(ctx, b, 3, 5, false, (f0, f1) => [0, 100 - f1 * 100, 10, (f1 - f0) * 100]);
    expect(rects.map((r) => r.map((v) => Math.round(v)))).toEqual([[0, 50, 10, 50], [0, 0, 10, 50]]);
  });

  it("is ticked at the major levels, a tick dropped when it would touch the one before", () => {
    const b = barBands(spec!, bandColours(spec!, ctxOf))!;
    expect(bandTicks(b, 0, 10, false, 200, 10, (v) => `${v}`).map((t) => t.label)).toEqual(["2", "4", "6"]);
    expect(bandTicks(b, 0, 10, false, 200, 50, (v) => `${v}`).map((t) => t.label)).toEqual(["2", "6"]);
    expect(bandTicks(b, 3, 5, false, 200, 10, (v) => `${v}`).map((t) => t.label)).toEqual(["4"]);
  });

  it("only a filled kind has bands", () => {
    expect(barBands(resolveContours({ kind: "lines" }, { count: 5, scale: "linear" }, 0, 10, false), [])).toBeUndefined();
    expect(barBands(null, [])).toBeUndefined();
  });
});
