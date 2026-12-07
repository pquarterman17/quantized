// A category axis on the second Y axis (item 54, P6): the ordinal positions the canvas gives Y2's rows, pinned by a wire fixture the export's
// pytest (`tests/test_axis_levels_y2.py`) loads too, and the request's `y2_cat`.
//
// Regenerate only after a DELIBERATE rule change:
//   CAT_Y2_FIXTURE_WRITE=1 npx vitest run src/lib/catY2.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { catSpec } from "./figureCatSpec";
import { categoricalY2Payload, withY2Categories } from "./catY2";
import type { PlotPayload } from "./plotdata";
import type { Dataset, DataStruct } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "cat_y2.json");
const N = Number.NaN;
const data = (): DataStruct => ({
  time: [1, 2, 3, 4, 5, 6, 7],
  // 0: text (codes), 1: numbers with gaps, 2: numbers with a level order
  values: [[0, 5, 30], [1, 1, 10], [2, 3, 20], [3, N, 10], [0, 1000, 30], [N, 3, 20], [1, 5, 10]],
  labels: ["Word", "Num", "Ordered"],
  units: ["", "", ""],
  metadata: {},
  cat_levels: { 0: ["b", "a", "10", "2", "unused"] },
  level_order: { 0: [1, 0, 2, 3], 2: [30, 10, 20] },
});
const col = (d: DataStruct, c: number) => d.values.map((r) => r[c]);
// Y1 plots column 2 (series 0, axis 0), Y2 plots `y2` (series 1, axis 1)
const payload = (d: DataStruct, y2: number): PlotPayload =>
  ({ data: [d.time, col(d, 2), col(d, y2)], series: [{ label: "Ordered", unit: "", axis: 0 }, { label: "y2", unit: "", axis: 1 }], xLabel: "x", xUnit: "" }) as unknown as PlotPayload;

const CASES = [
  { name: "a numeric column picked as Category on Y2: its distinct values ascending, a gap for the missing value", y2: 1, forced: true },
  { name: "a text column on Y2 is a category axis by itself, in the column's level order", y2: 0, forced: false },
];

describe("category Y2 wire fixture", () => {
  const d = data();
  const computed = {
    cases: CASES.map((c) => {
      const out = categoricalY2Payload(payload(d, c.y2), d, [2, c.y2], c.forced);
      const [, , y2] = out.data as unknown as (number | null)[][];
      return { ...c, y: col(d, 2), y2_values: col(d, c.y2), levels: undefined as number[] | undefined, labels: out.y2Categories, y2_positions: y2, left_untouched: (out.data as unknown as number[][])[1].every((v, i) => v === col(d, 2)[i]) };
    }),
  };

  it("matches the fixture the export loads", () => {
    const wire = { cases: computed.cases.map((c) => { const spec = catSpec({ xKey: null, y2Keys: [c.y2], xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 }, y2Fmt: { mode: "auto", digits: 2, ...(c.forced ? { category: true as const } : {}) } }, { id: "d", name: "d", data: d } as Dataset, [2, c.y2], false).y2_cat!; return { ...c, levels: spec.values }; }) };
    if (process.env.CAT_Y2_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(wire, null, 1).replace(/NaN/g, "null")}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(wire)));
  });

  it("only Y2 is mapped and its levels are named", () => {
    const out = categoricalY2Payload(payload(d, 1), d, [2, 1], true);
    expect(out.y2Categories).toEqual(["1", "3", "5", "1000"]);
    expect((out.data as unknown as (number | null)[][])[2]).toEqual([2, 0, 1, null, 3, 1, 2]);
    expect((out.data as unknown as number[][])[1]).toEqual(col(d, 2)); // the left curve keeps its values
  });

  it("a numeric Y2 that was not picked as Category, and a view with Y3 and further axes, stay plain numbers", () => {
    const p = payload(d, 1);
    expect(categoricalY2Payload(p, d, [2, 1], false)).toBe(p);
    expect(withY2Categories(p, d, [2, 1], null)).toBe(p);
    expect(withY2Categories(p, d, [2, 1], true).y2Categories).toBeDefined();
  });

  it("the request carries y2_cat for the picked Y2 only, and none beside Y3 axes or a split", () => {
    const ds = { id: "d", name: "d", data: d } as Dataset;
    const st = (category: boolean) => ({ xKey: null, y2Keys: [1], xFmt: { mode: "auto" as const, digits: 2 }, yFmt: { mode: "auto" as const, digits: 2 }, y2Fmt: category ? { mode: "auto" as const, digits: 2, category: true as const } : null });
    expect(catSpec(st(true), ds, [2, 1], false).y2_cat).toEqual({ values: [1, 3, 5, 1000], labels: ["1", "3", "5", "1000"] });
    expect(catSpec(st(false), ds, [2, 1], false).y2_cat).toBeUndefined(); // following Y's format: numbers
    expect(catSpec(st(true), ds, [2, 1], false, new Set([2])).y2_cat).toEqual({ values: [1, 3, 5, 1000], labels: ["1", "3", "5", "1000"] }); // a Y3 column is not Y2's
    expect(catSpec(st(true), ds, [2, 1], true).y2_cat).toBeUndefined();
  });
});
