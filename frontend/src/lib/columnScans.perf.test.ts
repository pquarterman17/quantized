// The per-edit column scans (modeling type, default channels, date flags) give
// what the column-copying forms gave, and do not read what they need not.
import { describe, expect, it } from "vitest";
import { finiteColumnCounts } from "./finiteColumnCounts";
import { inferModelingType } from "./modeling";
import { finitePairCount } from "./plotdata";
import { yAxisTime } from "./plotXTime";
import type { DataStruct } from "./types";

/** The previous implementation: copy the finite values, then count levels. */
function reference(column: readonly number[]) {
  const finite = column.filter((v) => Number.isFinite(v));
  if (finite.length < 12) return "continuous";
  const distinct = new Set(finite);
  return distinct.size <= 8 && distinct.size * 3 <= finite.length ? "nominal" : "continuous";
}

const columns: number[][] = [
  [],
  Array.from({ length: 11 }, () => 1),
  Array.from({ length: 12 }, () => 1),
  Array.from({ length: 24 }, (_, i) => i % 8),
  Array.from({ length: 23 }, (_, i) => i % 8),
  Array.from({ length: 100 }, (_, i) => i % 9),
  Array.from({ length: 100 }, (_, i) => (i % 2 ? NaN : i)),
  Array.from({ length: 40 }, (_, i) => (i % 2 ? 0 : -0)),
  [...Array.from({ length: 30 }, () => Infinity), 1, 2],
  Array.from({ length: 1000 }, (_, i) => (i < 990 ? i % 3 : i)),
];

/** Rows whose cell 0 counts its reads. */
function countedRows(n: number) {
  const reads = { n: 0 };
  const values = Array.from({ length: n }, (_, i) =>
    Object.defineProperty([] as number[], 0, {
      get: () => {
        reads.n++;
        return i;
      },
    }),
  );
  return { values, reads };
}

describe("column scans", () => {
  it("infers the same modeling type as the copying form", () => {
    for (const c of columns) expect(inferModelingType(c)).toBe(reference(c));
  });

  it("stops reading a measurement column after the ninth level", () => {
    const { values, reads } = countedRows(10_000);
    function* column() {
      for (const row of values) yield row[0];
    }
    expect(inferModelingType(column())).toBe("continuous");
    expect(reads.n).toBe(9);
  });

  it("counts finite pairs like finitePairCount on each column", () => {
    const values = columns[9].map((v, i) => [v, columns[6][i % 100], i % 7 ? i : NaN]);
    const time = values.map((_, i) => (i % 5 ? i : Infinity));
    for (const [xs, xKey] of [[time, 0], [null, 2]] as const) {
      const x = xs ?? values.map((row) => row[xKey]);
      const want = [0, 1, 2].map((c) => finitePairCount(x, values.map((row) => row[c])));
      expect(finiteColumnCounts(xs, xKey, values, [0, 1, 2])).toEqual(want);
    }
  });

  it("reads no cell of a numeric column to decide it is not a date axis", () => {
    const { values, reads } = countedRows(100);
    const ds: DataStruct = { time: values.map((_, i) => i), values, labels: ["a"], units: [""], metadata: {} };
    expect(yAxisTime(ds, [0])).toBeNull();
    expect(reads.n).toBe(0);
  });
});
