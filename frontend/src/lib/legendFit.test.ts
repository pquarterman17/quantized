import { describe, expect, it } from "vitest";

import { columnCounts, fitBox, fitNear, NEAR, type Room } from "./legendFit";
import type { Box } from "./legendSpot";

/** A box of `rows` rows, a column 100 and a row 20 px, standing at (x, y). */
const box = (rows: number, x: number, y: number) => (columns: number, scale: number) => [x, y, 100 * columns * scale, 20 * Math.ceil(rows / columns) * scale] as const;
const stage: Box = [0, 0, 400, 300];
const over = (f: { x: number; y: number }, w: number, h: number, t: Box) => f.x < t[2] && t[0] < f.x + w && f.y < t[3] && t[1] < f.y + h;

describe("fitBox", () => {
  it("leaves a box that fits as it was asked for", () => {
    expect(fitBox(box(4, 10, 10), 4, 1, { region: stage, texts: [] })).toEqual({ columns: 1, scale: 1, x: 10, y: 10, covers: 0 });
  });

  it("lays a box too tall for its room out in columns before it makes the text smaller", () => {
    expect(fitBox(box(25, 10, 10), 25, 1, { region: stage, texts: [] })).toMatchObject({ columns: 2, scale: 1, y: 10, covers: 0 });
    expect(fitBox(box(64, 10, 10), 64, 1, { region: stage, texts: [] })).toMatchObject({ covers: 0, scale: 0.9, columns: 4 });
  });

  it("takes fewer columns when it is too wide", () => {
    expect(fitBox(box(6, 0, 0), 6, 6, { region: stage, texts: [] })).toMatchObject({ columns: 4, scale: 1 });
  });

  it("makes the text smaller before it covers the marks, and covers them before any text", () => {
    const number: Box = [310, 0, 330, 300];
    const beside: Room = { region: stage, texts: [number], plots: [[0, 0, 300, 300]], gap: 0 };
    expect(fitBox(box(3, 332, 50), 3, 1, beside)).toMatchObject({ covers: 0, scale: 0.7 }); // 70 px of margin
    const narrow = fitBox(box(3, 332, 50), 3, 1, { ...beside, texts: [[310, 0, 380, 300]] });
    expect(narrow.covers).toBe(1);
    expect(over(narrow, 100 * narrow.scale, 60 * narrow.scale, [310, 0, 380, 300])).toBe(false);
  });

  it("stands past its region, clear of the texts there, when it is larger at the smallest text", () => {
    const text: Box = [0, 60, 400, 80];
    const f = fitBox(box(8, 100, 100), 8, 1, { region: [100, 100, 160, 140], texts: [], beyond: { region: stage, texts: [text] } }, 0.9);
    expect(f).toMatchObject({ scale: 0.9, covers: 1 });
    expect(over(f, 90 * f.columns, 18 * Math.ceil(8 / f.columns), text)).toBe(false);
  });

  it("never goes under the smallest text", () => {
    expect(fitBox(box(200, 0, 0), 200, 1, { region: stage, texts: [] }, 0.8).scale).toBe(0.8);
  });
});

describe("fitNear, a box the person put somewhere", () => {
  const near = (rows: number, x: number, y: number, texts: Box[], least = 0) => fitNear(box(rows, x, y), rows, 1, stage, texts, 0, least);

  it("stays as it is and where it is over anything but a text", () => {
    expect(near(6, 150, 90, [])).toEqual({ columns: 1, scale: 1, x: 150, y: 90, covers: 0 });
  });

  it("steps off a text at the columns it has while a clear spot is near", () => {
    expect(near(6, 150, 90, [[140, 100, 165, 150]])).toMatchObject({ columns: 1, scale: 1, x: 165, y: 90 });
  });

  // review five, finding 4: a slip laid a polar legend out as a strip on the far side of the plot
  it("takes the layout with the shortest way when none is near, and no smaller text for a few px", () => {
    const wall: Box[] = [[0, 100, 400, 110], [0, 200, 400, 210]]; // bands of 100, 90 and 90 px: six rows of 20 fit in none
    const f = near(6, 150, 105, wall)!;
    expect(f).toMatchObject({ columns: 2, scale: 1 });
    expect(Math.hypot(f.x - 150, f.y - 105)).toBeLessThan(NEAR);
  });

  // near the stage's right edge a wide strip has to come back a long way: that is way too
  it("counts the way back onto the stage against a wider layout", () => {
    expect(near(6, 290, 90, [[340, 0, 360, 300]])).toMatchObject({ columns: 1, x: 240 });
  });

  it("leaves the only clear spot of a layout for another one when it is dragged away from it", () => {
    const wall: Box[] = [[0, 130, 400, 300]]; // a clear band of 130 px over it
    const here = fitNear(box(6, 150, 200), 6, 1, stage, wall, 0)!;
    expect(here.covers).toBe(0);
    const next = fitNear(box(6, 150, 200), 6, 1, stage, wall, 0, 0, [here.x, here.y])!;
    expect(Math.hypot(next.x - here.x, next.y - here.y)).toBeGreaterThanOrEqual(8);
    expect(next.covers).toBe(0);
  });

  it("has no answer when every layout covers a text", () => {
    expect(near(6, 150, 90, [[0, 0, 400, 300]])).toBeNull();
  });
});

it("columnCounts tries the stated count, then fewer, then more", () => {
  expect(columnCounts(6, 2, [200, 60], [1000, 1000])).toEqual([2, 1, 3, 6]); // 4 and 5 columns have as many lines as 3
  expect(columnCounts(6, 1, [100, 120], [250, 1000])).toEqual([1, 2]);
});
