import { describe, expect, it } from "vitest";

import { closeProblem, edgeAt, insertVertex, moveVertex, clampShift, onOutline, pointInPolygon, polygonRefusal, polygonRegion, polygonToPx, removeVertex, signedArea, translatePolygon, vertexAt, type RoiPolygon } from "./roiPolygon";

const tri: RoiPolygon = { space: "map", axes: ["A", "B"], points: [[0, 0], [4, 0], [2, 3]] };

describe("roiPolygon geometry", () => {
  it("shoelace area, signed by winding", () => {
    expect(signedArea(tri.points)).toBeCloseTo(6, 12);
    expect(signedArea([...tri.points].reverse())).toBeCloseTo(-6, 12);
  });

  it("refuses to close fewer than three vertices, a non-finite one, or a collinear outline", () => {
    expect(closeProblem([[0, 0], [1, 1]])).toMatch(/at least 3 vertices \(2 so far\)/);
    expect(closeProblem([[0, 0], [1, NaN], [2, 0]])).toMatch(/not a finite number/);
    expect(closeProblem([[0, 0], [1, 1], [2, 2]])).toMatch(/lie on a line/);
    expect(closeProblem(tri.points)).toBeNull();
  });

  it("projects every vertex, or none when one falls outside the plot", () => {
    const project = (x: number, y: number): [number, number] | null => (x > 3 ? null : [x * 10, y * 10]);
    expect(polygonToPx([[0, 0], [1, 2]], project)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 20 }]);
    expect(polygonToPx([[0, 0], [5, 2]], project)).toBeNull();
  });

  it("finds the nearest vertex within the radius, and the outline", () => {
    const px = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 20, y: 30 }];
    expect(vertexAt(px, { x: 42, y: 3 })).toBe(1);
    expect(vertexAt(px, { x: 20, y: 0 })).toBe(-1);
    expect(onOutline(px, { x: 20, y: 2 })).toBe(true);
    expect(onOutline(px, { x: 20, y: 12 })).toBe(false);
  });

  it("moves one vertex without touching the original", () => {
    const moved = moveVertex(tri, 2, 9, 9);
    expect(moved.points).toEqual([[0, 0], [4, 0], [9, 9]]);
    expect(tri.points[2]).toEqual([2, 3]);
    expect(moved.axes).toEqual(["A", "B"]);
  });

  it("is the backend's polygon region, and its refusal names what needs a rectangle", () => {
    expect(polygonRegion(tri)).toEqual({ kind: "polygon", points: [[0, 0], [4, 0], [2, 3]] });
    expect(polygonRefusal("Crop")).toMatch(/not a box: Crop needs a rectangle/);
  });
});

describe("vertex insert and remove", () => {
  const sq: RoiPolygon = { space: "q", points: [[0, 0], [10, 0], [10, 10], [0, 10]] };
  const pxSq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];

  it("edgeAt names the nearest edge and the foot point, or null when far", () => {
    expect(edgeAt(pxSq, { x: 40, y: 3 })).toEqual({ edge: 0, px: { x: 40, y: 0 } });
    expect(edgeAt(pxSq, { x: 2, y: 60 })?.edge).toBe(3); // the closing edge
    expect(edgeAt(pxSq, { x: 50, y: 50 })).toBeNull();
  });

  it("insertVertex puts the point after its edge and leaves every other vertex bit-identical", () => {
    const out = insertVertex(sq, 3, 0, 5);
    expect(out.points).toEqual([[0, 0], [10, 0], [10, 10], [0, 10], [0, 5]]);
    expect(Math.abs(signedArea(out.points))).toBe(Math.abs(signedArea(sq.points))); // on the edge: same area
    expect(sq.points).toHaveLength(4); // input untouched
  });

  it("removeVertex drops one, and refuses when fewer than 3 or no area would remain", () => {
    expect(removeVertex(sq, 1)).toEqual({ polygon: { space: "q", points: [[0, 0], [10, 10], [0, 10]] } });
    const tri: RoiPolygon = { space: "q", points: [[0, 0], [1, 0], [0, 1]] };
    expect(removeVertex(tri, 0)).toMatchObject({ problem: expect.stringMatching(/at least 3 vertices/) });
    const flat: RoiPolygon = { space: "q", points: [[0, 0], [1, 1], [2, 2], [0, 5]] };
    expect(removeVertex(flat, 3)).toMatchObject({ problem: expect.stringMatching(/on a line/) });
  });
});

describe("whole-polygon move helpers", () => {
  it("pointInPolygon is the even-odd interior", () => {
    const px = tri.points.map(([x, y]) => ({ x, y }));
    expect(pointInPolygon(px, 2, 1)).toBe(true);
    expect(pointInPolygon(px, 0.2, 2)).toBe(false);
    expect(pointInPolygon(px, 5, 1)).toBe(false);
    const bow = [{ x: 0, y: 0 }, { x: 4, y: 4 }, { x: 4, y: 0 }, { x: 0, y: 4 }]; // self-crossing: the two lobes
    expect(pointInPolygon(bow, 3.5, 2)).toBe(true);
    expect(pointInPolygon(bow, 2, 3.5)).toBe(false);
  });
  it("translatePolygon shifts every vertex by the same data amount and keeps the area", () => {
    const moved = translatePolygon(tri, 1.25, -0.5);
    expect(moved.points).toEqual([[1.25, -0.5], [5.25, -0.5], [3.25, 2.5]]);
    expect(signedArea(moved.points)).toBeCloseTo(signedArea(tri.points), 12);
    expect(moved.axes).toEqual(tri.axes);
  });
  it("clampShift stops the polygon at the map edge by one common amount", () => {
    expect(clampShift(tri.points, 100, 100, [0, 10], [0, 8])).toEqual([6, 5]);
    expect(clampShift(tri.points, -100, -100, [0, 10], [0, 8])).toEqual([0, 0]);
    expect(clampShift(tri.points, 1, 2, [0, 10], [0, 8])).toEqual([1, 2]);
    expect(clampShift(tri.points, 100, 0, [10, 0], [8, 0])).toEqual([6, 0]); // reversed axis range
  });
});
