import { describe, expect, it } from "vitest";

import { MAX_COLUMNS, sparkLine, sparkRuns } from "./sparkline";

const sheet = (col: number[], second?: number[]) => ({ time: col.map((_, i) => i), values: col.map((v, i) => [v, second ? second[i] : v * 2]) });

describe("the sparkline of a column", () => {
  it("draws a short column point by point and breaks the line at a missing cell", () => {
    const line = sparkLine(sheet([1, 2, Number.NaN, 4, 5]), 0, undefined, 50);
    expect(line.kind).toBe("points");
    const runs = sparkRuns(line, 50, 22);
    expect(runs.map((r) => r.length / 2)).toEqual([2, 2]); // two runs of two points: the missing third row is a gap
    expect(runs[0][0]).toBe(0);
    expect(runs[1][runs[1].length - 2]).toBe(49); // the last row sits at the right edge
  });

  it("leaves out the rows dropped from analysis, as the plot does", () => {
    const data = sheet([1, 2, 3, 4, 5]);
    const line = sparkLine(data, 0, new Set([1, 3]), 50);
    expect([...line.v]).toEqual([1, 3, 5]);
    expect([line.lo, line.hi]).toEqual([1, 5]);
  });

  it("reads the X column and a computed column the same way", () => {
    expect([...sparkLine(sheet([5, 6]), -1, undefined, 50).v]).toEqual([0, 1]);
  });

  it("reduces a long column to the smallest and largest value of each pixel: a spike is never lost", () => {
    const n = 100_000;
    const col = Array.from({ length: n }, (_, i) => Math.sin(i / 700));
    col[54_321] = 9; // a one-row spike
    const line = sparkLine(sheet(col), 0, undefined, 100);
    expect(line.kind).toBe("bins");
    expect(line.v).toHaveLength(200);
    const bin = Math.floor((54_321 * 100) / n);
    expect(line.v[2 * bin + 1]).toBe(9);
    // each bin's extremes equal an independent scan of its rows
    for (const b of [0, 17, 99]) {
      const rows = col.slice(Math.floor((b * n) / 100), Math.floor(((b + 1) * n) / 100));
      expect(line.v[2 * b]).toBeCloseTo(Math.min(...rows), 5);
      expect(line.v[2 * b + 1]).toBeCloseTo(Math.max(...rows), 5);
    }
  });

  it("a stretch of missing cells wider than a pixel breaks the line; a lone missing cell inside a pixel does not", () => {
    const col = Array.from({ length: 1000 }, (_, i) => i);
    col[500] = Number.NaN; // one cell in a bin of ten rows
    for (let i = 700; i < 800; i++) col[i] = Number.NaN; // ten whole bins
    const runs = sparkRuns(sparkLine(sheet(col), 0, undefined, 100), 100, 22);
    expect(runs).toHaveLength(2);
  });

  it("a column with one value is a flat line in the middle, a column with none draws nothing", () => {
    expect(sparkRuns(sparkLine(sheet([3, 3, 3]), 0, undefined, 50), 50, 22)[0].filter((_, i) => i % 2)).toEqual([11, 11, 11]);
    expect(sparkRuns(sparkLine(sheet([Number.NaN, Number.NaN]), 0, undefined, 50), 50, 22)).toEqual([]);
  });

  it("is cached by the column's data: a repeat is the same object, new data or other dropped rows are not", () => {
    const data = sheet([1, 2, 3, 4]);
    const drop = new Set([0]);
    const a = sparkLine(data, 0, drop, 80);
    expect(sparkLine(data, 0, drop, 80)).toBe(a);
    expect(sparkLine(data, 1, drop, 80)).not.toBe(a);
    expect(sparkLine(data, 0, new Set([0]), 80)).not.toBe(a); // another set of dropped rows
    expect(sparkLine({ ...data, values: data.values.map((r) => [...r]) }, 0, drop, 80)).not.toBe(a); // an edit makes a new value matrix
  });

  it("holds at most MAX_COLUMNS columns of one sheet", () => {
    const data = { time: [0, 1], values: [Array.from({ length: 200 }, (_, i) => i), Array.from({ length: 200 }, (_, i) => -i)] };
    const first = sparkLine(data, 0, undefined, 50);
    for (let c = 1; c <= MAX_COLUMNS; c++) sparkLine(data, c, undefined, 50);
    expect(sparkLine(data, 0, undefined, 50)).not.toBe(first); // the oldest was let go
  });
});
