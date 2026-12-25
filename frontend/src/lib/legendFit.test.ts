import { describe, expect, it } from "vitest";

import { columnCounts, fitBox, type Room } from "./legendFit";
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

it("columnCounts tries the stated count, then fewer, then more", () => {
  expect(columnCounts(6, 2, [200, 60], [1000, 1000])).toEqual([2, 1, 3, 6]); // 4 and 5 columns have as many lines as 3
  expect(columnCounts(6, 1, [100, 120], [250, 1000])).toEqual([1, 2]);
});
