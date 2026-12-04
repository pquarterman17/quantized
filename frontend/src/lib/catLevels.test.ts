// The levels of a category axis (P6), pinned by a wire fixture that the export's pytest (`tests/test_axis_levels.py`,
// `calc/axis_levels.py`) loads too: the order of the column's levels, an unused level (not drawn), a missing value (a gap), a level
// text that is a number (stays text), a numeric column picked as Category (its distinct values ascending), a column's own level order,
// and the two refusals. The ordinal positions the canvas gives each row are what the export must give.
//
// Regenerate only after a DELIBERATE rule change:
//   CAT_LEVELS_FIXTURE_WRITE=1 npx vitest run src/lib/catLevels.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { catLevels, MAX_CATEGORIES } from "./catLevels";
import { catRefusal } from "./catRefusal";
import { categoricalYPayload } from "./plotdata";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "cat_levels.json");
const N = Number.NaN;
const data = (): DataStruct => ({
  time: [1, 2, 3, 4, 5, 6, 7],
  // 0: text (codes), 1: numbers with gaps, 2: numbers with a level order, 3: a second text column
  values: [[0, 5, 30, 0], [1, 1, 10, 1], [2, 3, 20, 0], [3, N, 10, 1], [0, 1000, 30, 0], [N, 3, 20, 1], [1, 5, 10, 0]],
  labels: ["Word", "Num", "Ordered", "Other"],
  units: ["", "", "", ""],
  metadata: {},
  cat_levels: { 0: ["b", "a", "10", "2", "unused"], 3: ["x", "y"] },
  level_order: { 0: [1, 0, 2, 3], 2: [30, 10, 20] },
});

const col = (d: DataStruct, c: number) => d.values.map((r) => r[c]);
const positions = (values: number[], levels: number[]) => values.map((v) => (Number.isFinite(v) && levels.includes(v) ? levels.indexOf(v) : null));

const CASES = [
  { name: "a text column: its level order, the unused level left out, a level text that is a number stays text", cols: [0], forced: false },
  { name: "a numeric column picked as Category: distinct values ascending, a gap for the missing value", cols: [1], forced: true },
  { name: "a numeric column with a level order of its own", cols: [2], forced: true },
  { name: "two numeric columns on one axis: their values together", cols: [1, 2], forced: true },
];

describe("category levels wire fixture", () => {
  const d = data();
  const computed = {
    cases: CASES.map((c) => {
      const cat = catLevels(d, c.cols, c.forced)!;
      return { ...c, levels: cat.levels, labels: cat.labels, rows: c.cols.map((k) => ({ values: col(d, k), positions: positions(col(d, k), cat.levels) })) };
    }),
  };

  it("matches the fixture the export loads", () => {
    if (process.env.CAT_LEVELS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(computed, null, 1).replace(/NaN/g, "null")}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(computed)));
  });

  it("states the rules", () => {
    const by = (i: number) => computed.cases[i];
    expect(by(0).levels).toEqual([1, 0, 2, 3]);
    expect(by(0).labels).toEqual(["a", "b", "10", "2"]);
    expect(by(1).levels).toEqual([1, 3, 5, 1000]);
    expect(by(2).levels).toEqual([30, 10, 20]);
    expect(by(1).rows[0].positions).toEqual([2, 0, 1, null, 3, 1, 2]); // the missing value is a gap
  });

  it("refuses with the reason: more than 200 levels, several text columns, a numeric column nobody picked", () => {
    const many = { ...d, values: Array.from({ length: MAX_CATEGORIES + 1 }, (_, i) => [i, 0, 0, 0]), time: Array.from({ length: MAX_CATEGORIES + 1 }, (_, i) => i) };
    expect(catRefusal(many, [0], true)).toMatch(/at most 200 levels/);
    expect(catLevels(many, [1], true)).not.toBeNull(); // the other column has one level
    expect(catRefusal(d, [0, 3], false)).toMatch(/one text column/);
    expect(catRefusal(d, [1], false)).toMatch(/numeric/);
    expect(catLevels(d, [1], false)).toBeNull();
  });

  it("the resolver and the popup's reasons agree: a reason exactly when there are no levels", () => {
    for (const [cols, forced] of [[[0], false], [[1], false], [[1], true], [[0, 3], false], [[1, 2], true], [[], true]] as const) {
      expect(catRefusal(d, cols, forced) === null).toBe(catLevels(d, cols, forced) !== null);
    }
  });

  it("the canvas puts each row of the left Y at its level's position, a curve on Y2 stays as it is", () => {
    const payload = { data: [[1, 2, 3], [0, 1, 2], [5, 6, 7]], series: [{ label: "Word", unit: "", axis: 0 }, { label: "Num", unit: "", axis: 1 }], xLabel: "x", xUnit: "" } as unknown as PlotPayload;
    const out = categoricalYPayload(payload, d, [0, 1], [1], false);
    expect(out.data[1]).toEqual([1, 0, 2]); // a, b... positions of codes 0,1,2 in [1,0,2,3]
    expect(out.data[2]).toEqual([5, 6, 7]);
    expect(out.yCategories).toEqual(["a", "b", "10", "2"]);
    expect(categoricalYPayload(payload, d, [1, 2], null, false).yCategories).toBeUndefined(); // numeric, not picked
  });
});
