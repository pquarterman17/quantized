// The shared predicate of the plotted values inside an elided stretch (pass 17 U3). Twin of
// `calc/axis_break_cut.py`; both read the `predicate` rows of
// `tests/fixtures/wire/stat_value_cut.json` (Python half: `tests/test_stat_value_cut.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { cutNote, valuesInCut } from "./axisBreakCut";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/stat_value_cut.json"), "utf-8")) as {
  predicate: { values: (number | null)[]; breaks: [number, number][]; count: number }[];
};

describe("valuesInCut and cutNote", () => {
  it.each(FIXTURE.predicate.map((r, i) => [i, r] as const))("fixture row %i", (_i, row) => {
    const values = row.values.map((v) => (v === null ? Number.NaN : v));
    expect(valuesInCut(values, row.breaks)).toHaveLength(row.count);
    expect(cutNote(values, row.breaks) === null).toBe(row.count === 0);
  });

  it("reads singular and plural", () => {
    expect(cutNote([10], [[8, 15]])).toMatch(/^1 plotted value lies inside an elided stretch/);
    expect(cutNote([10, 11], [[8, 15]])).toMatch(/^2 plotted values lie inside an elided stretch/);
    expect(cutNote([1], [[8, 15]])).toBeNull();
    expect(cutNote([10], undefined)).toBeNull();
  });
});
