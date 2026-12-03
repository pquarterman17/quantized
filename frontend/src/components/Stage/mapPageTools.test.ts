// Every tool on a map that carries an imported page's FRAME reads one mapping, `mapExtent` (mapPageDraw.ts): the cells the
// pointer is over, a box and a polygon's corners, a slice, the cell labels, the scale bar and the contour lines, on a
// forward frame AND on one whose Y is reversed (the confusion matrix: 1 at the top). With no page nothing moves.
import { describe, expect, it, vi } from "vitest";

import { computeContours } from "../../lib/contour";
import type { MapPayload } from "../../lib/mapdataFetch";
import { resolveScaleBar } from "../../lib/mapScaleBar";
import { clampShift } from "../../lib/roiPolygon";
import type { MapSliceDef } from "../../lib/mapView";
import { ringToCanvas } from "../../lib/contour";
import { drawCellLabels } from "./mapCellLabels";
import { extentRanges, mapExtent } from "./mapPageDraw";
import { dataToPx, hitTest, plotRect } from "./mapRender";
import { drawMapScaleBar } from "./mapScaleBarDraw";
import { annotationOnMap, sliceDataEnds } from "./mapSliceGeometry";
import { pxToData } from "./useMapRoi";

const W = 600;
const H = 500;
const AXIS = [1, 2, 3];
// z[j][i] = 10 * j + i: every cell its own value, so "the cell under the pointer" is checkable
const ZGRID = AXIS.map((_, j) => AXIS.map((__, i) => 10 * j + i));
const base: MapPayload = {
  xAxis: AXIS, yAxis: AXIS, zGrid: ZGRID, xLabel: "x", xUnit: "mm", yLabel: "y", yUnit: "", zLabel: "z", zUnit: "", zMin: 0, zMax: 22,
};
const FRAMES = {
  forward: [0.5, 3.5, 0.5, 3.5] as [number, number, number, number],
  reversed: [0.5, 3.5, 3.5, 0.5] as [number, number, number, number], // 1 at the top
};
const withFrame = (frame: [number, number, number, number] | null): MapPayload => (frame ? { ...base, page: { frame, steps: [1, 1], notes: [] } } : base);

/** A canvas context that records what is drawn. */
function recorder() {
  const calls: { op: string; args: unknown[] }[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => undefined : (...args: unknown[]) => void calls.push({ op: k, args })),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, of: (op: string) => calls.filter((c) => c.op === op).map((c) => c.args as number[]) };
}

describe.each(Object.entries(FRAMES))("a %s framed page", (_name, frame) => {
  const p = withFrame(frame);
  const rect = plotRect(p, W, H);

  it("reads the cell under the pointer: each cell's centre is where its own value is", () => {
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const px = dataToPx(p, W, H, AXIS[i], AXIS[j]) as [number, number];
        expect(hitTest(p, W, H, px[0], px[1])?.z).toBe(ZGRID[j][i]);
        const back = pxToData(p, W, H, px[0], px[1]) as { x: number; y: number };
        expect(back.x).toBeCloseTo(AXIS[i]);
        expect(back.y).toBeCloseTo(AXIS[j]);
      }
    }
  });

  it("puts the page's top where the frame says: the cell at y = 1 is at the top only when Y is reversed", () => {
    const y1 = (dataToPx(p, W, H, 1, 1) as [number, number])[1];
    const y3 = (dataToPx(p, W, H, 1, 3) as [number, number])[1];
    expect(y1 < y3).toBe(frame[2] > frame[3]);
  });

  it("selects the cells a box and a polygon cover: the corners of two cells' outer edges are theirs and nobody else's", () => {
    // drag from the outer corner of cell (x=2, y=2) to the outer corner of cell (x=3, y=3)
    const a = dataToPx(p, W, H, 1.5, 1.5) as [number, number];
    const b = dataToPx(p, W, H, 3.5, 3.5) as [number, number];
    const p0 = pxToData(p, W, H, a[0], a[1]) as { x: number; y: number };
    const p1 = pxToData(p, W, H, b[0], b[1]) as { x: number; y: number };
    const inside = (x: number, y: number) => x >= Math.min(p0.x, p1.x) && x <= Math.max(p0.x, p1.x) && y >= Math.min(p0.y, p1.y) && y <= Math.max(p0.y, p1.y);
    const cells = AXIS.flatMap((y, j) => AXIS.flatMap((x, i) => (inside(x, y) ? [ZGRID[j][i]] : [])));
    expect(cells.sort()).toEqual([11, 12, 21, 22]);
  });

  it("holds a moved polygon inside the frame's own edge, whatever its direction", () => {
    const [xr, yr] = extentRanges(p);
    expect([xr, yr]).toEqual([[0.5, 3.5], [0.5, 3.5]]);
    const [dx, dy] = clampShift([[3, 3], [3.4, 3.4]], 5, 5, xr, yr);
    expect([dx, dy]).toEqual([0.1, 0.1].map((v) => expect.closeTo(v, 9)));
  });

  it("draws a slice through a row at that row's own pixel, over the frame's full width", () => {
    const def: MapSliceDef = { id: "s", kind: "h", a: { x: 2, y: 2 }, width: 0, space: "angular" };
    const ends = sliceDataEnds(def, p) as [[number, number], [number, number]];
    expect(ends).toEqual([[0.5, 2], [3.5, 2]]); // the frame's ends, not the first and last centre
    const row = (dataToPx(p, W, H, 2, 2) as [number, number])[1];
    for (const [x, y] of ends) expect((dataToPx(p, W, H, x, y) as [number, number])[1]).toBeCloseTo(row);
    // the values read along it are that row's
    const along = [0.7, 1.5, 2.9].map((x) => hitTest(p, W, H, (dataToPx(p, W, H, x, 2) as [number, number])[0], row)?.z);
    expect(along).toEqual([ZGRID[1][0], ZGRID[1][1], ZGRID[1][2]].map((v, k) => (k === 1 ? v : v)));
    // and a label at the frame's corner cell is on the map; one past the frame is not
    expect(annotationOnMap({ id: "a", x: 0.6, y: 0.6, text: "t", space: null }, p, null)).toBe(true);
    expect(annotationOnMap({ id: "a", x: 3.6, y: 2, text: "t", space: null }, p, null)).toBe(false);
  });

  it("puts every cell label on its own cell, in the cell's own value", () => {
    const { ctx, of, calls } = recorder();
    drawCellLabels(ctx, p, rect, { format: "general", precision: 3, native: { xAxis: AXIS, yAxis: AXIS, values: ZGRID } }, 0, 22, false, "viridis");
    const texts = calls.filter((c) => c.op === "fillText").map((c) => c.args as [string, number, number]);
    expect(texts).toHaveLength(9);
    for (const [text, x, y] of texts) {
      const j = Math.floor(Number(text) / 10);
      const i = Number(text) % 10;
      const c = dataToPx(p, W, H, AXIS[i], AXIS[j]) as [number, number];
      expect([x, y]).toEqual([expect.closeTo(c[0], 6), expect.closeTo(c[1], 6)]);
    }
    expect(of("fillText").length).toBe(9);
  });

  it("labels the displayed grid on its own cells too", () => {
    const { ctx, calls } = recorder();
    drawCellLabels(ctx, p, rect, { format: "general", precision: 3 }, 0, 22, false, "viridis");
    const texts = calls.filter((c) => c.op === "fillText").map((c) => c.args as [string, number, number]);
    expect(texts).toHaveLength(9);
    for (const [text, x, y] of texts) {
      const c = dataToPx(p, W, H, AXIS[Number(text) % 10], AXIS[Math.floor(Number(text) / 10)]) as [number, number];
      expect([x, y]).toEqual([expect.closeTo(c[0], 6), expect.closeTo(c[1], 6)]);
    }
  });

  it("draws a scale bar as long as its label says, in the X data the frame shows", () => {
    const { ctx, of } = recorder();
    drawMapScaleBar(ctx, p, rect, { corner: "br", color: "#fff", length: 1 });
    const [[x0], [x1]] = [of("moveTo")[0], of("lineTo")[0]];
    const { xmin, xmax } = mapExtent(p);
    expect(resolveScaleBar({ length: 1 }, Math.abs(xmax - xmin), "mm")?.length).toBe(1);
    expect(x1 - x0).toBeCloseTo((1 / Math.abs(xmax - xmin)) * rect.w, 6);
  });

  it("runs the contour lines where the values are", () => {
    // z = x + y: the 3.5 line crosses the rows y = 1 and y = 2 at x = 2.5 and x = 1.5
    const z = AXIS.map((_, j) => AXIS.map((__, i) => AXIS[i] + AXIS[j]));
    const rings = computeContours(AXIS, AXIS, z, [3.5])[0].rings;
    const pts = rings.flatMap((r) => ringToCanvas(r, AXIS, AXIS, rect, mapExtent(p)));
    const near = (x: number, y: number) => {
      const c = dataToPx(p, W, H, x, y) as [number, number];
      return Math.min(...pts.map(([px, py]) => Math.hypot(px - c[0], py - c[1])));
    };
    expect(near(2.5, 1)).toBeLessThan(1e-6);
    expect(near(1.5, 2)).toBeLessThan(1e-6);
    expect(near(3, 3)).toBeGreaterThan(1); // the far corner, where z = 6, is not on the line
  });
});

describe("with no page every tool maps the data's own ends, as before", () => {
  it("keeps the extent, the image box and the aspect on the first and last centre", () => {
    expect(mapExtent(base)).toEqual({ xmin: 1, xmax: 3, ymin: 1, ymax: 3 });
    const rect = plotRect(base, W, H);
    expect((dataToPx(base, W, H, 1, 1) as [number, number])[0]).toBe(rect.x);
    expect((dataToPx(base, W, H, 3, 3) as [number, number])[1]).toBe(rect.y);
  });
  it("labels the displayed grid at index steps, not data positions", () => {
    const { ctx, calls } = recorder();
    const rect = plotRect(base, W, H);
    drawCellLabels(ctx, base, rect, { format: "general", precision: 3 }, 0, 22, false, "viridis");
    const [first] = calls.filter((c) => c.op === "fillText").map((c) => c.args as [string, number, number]);
    expect(first.slice(1)).toEqual([rect.x, rect.y + rect.h]); // cell (0, 0) on the lower-left corner
  });
  it("draws the scale bar on the span of the first and last centre", () => {
    const { ctx, of } = recorder();
    const rect = plotRect(base, W, H);
    drawMapScaleBar(ctx, base, rect, { corner: "br", color: "#fff", length: 1 });
    const [[x0], [x1]] = [of("moveTo")[0], of("lineTo")[0]];
    expect(x1 - x0).toBeCloseTo((1 / 2) * rect.w, 6);
  });
});

vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
