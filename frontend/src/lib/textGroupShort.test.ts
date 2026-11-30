// A text category column that stops before the sheet's last row (wave 32, F-180). The fixture is
// `tests/fixtures/wire/text_group_short.json`: its counts are pandas `value_counts(dropna=True)` of the padded
// column (asserted by `tests/test_text_group_short.py`); here the app's rule must give the same.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { textGroupColumns, withTextGroupData } from "./groupableColumns";
import { groupColumns, groupReader } from "./sigGroupColumns";
import { textFacetRows, TEXT_FACET_BASE } from "./textFacet";
import type { DataStruct } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/text_group_short.json"), "utf-8")) as {
  rows: number; cells: string[]; counts: Record<string, number>; left_out: number; levels: string[]; codes: (number | null)[];
};

const sheet = (cells: unknown[], rows = FIX.rows, extra: Record<string, unknown> = {}): DataStruct => ({
  time: Array.from({ length: rows }, (_, i) => i + 1),
  values: Array.from({ length: rows }, (_, i) => [i * 10]),
  labels: ["val"], units: [""],
  metadata: { origin_text_columns: { A: cells }, ...extra },
});

describe("a text column that stops before the sheet's last row", () => {
  it("is offered as a group, and its counts are pandas value_counts(dropna=True)", () => {
    const d = sheet(FIX.cells);
    expect(textGroupColumns(d).map((c) => c.label)).toEqual(["A"]);
    const g = withTextGroupData(d);
    expect(g.values).toHaveLength(FIX.rows);
    const codes = g.values.map((r) => r[1]);
    expect(codes.map((c) => (Number.isNaN(c) ? null : c))).toEqual(FIX.codes);
    expect(g.cat_levels?.[1]).toEqual(FIX.levels);
    const counts: Record<string, number> = {};
    codes.forEach((c) => { if (!Number.isNaN(c)) counts[FIX.levels[c]] = (counts[FIX.levels[c]] ?? 0) + 1; });
    expect(counts).toEqual(FIX.counts);
    expect(codes.filter(Number.isNaN)).toHaveLength(FIX.left_out);
  });

  it("is read the same way by the facet and the sig-mark pickers", () => {
    const d = sheet(FIX.cells);
    expect(textFacetRows(d, TEXT_FACET_BASE)).toEqual(FIX.codes.map((c) => (c == null ? null : FIX.levels[c])));
    expect(groupColumns(d).map((c) => c.label)).toEqual(["A"]);
    const r = groupReader(d, d, null, -2);
    if ("error" in r) throw new Error(r.error);
    expect(Array.from({ length: FIX.rows }, (_, i) => r.at(i))).toEqual(FIX.codes.map((c) => (c == null ? undefined : FIX.levels[c])));
  });

  it("is refused when it is LONGER than the sheet, and when a sampled preview numbers its rows differently", () => {
    expect(textGroupColumns(sheet(Array(FIX.rows + 1).fill("a")))).toEqual([]);
    expect(textFacetRows(sheet(Array(FIX.rows + 1).fill("a")), TEXT_FACET_BASE)).toEqual([]);
    const sampled = sheet(FIX.cells, FIX.rows, { preview_source_rows: [0, 2, 4, 6, 8, 10, 12, 14, 16] });
    expect(textGroupColumns(sampled)).toEqual([]);
    expect(textFacetRows(sampled, TEXT_FACET_BASE)).toEqual([]);
    expect("error" in groupReader(sampled, sampled, null, -2)).toBe(true);
  });

  it("leaves a column that fills every row exactly as before", () => {
    const full = Array.from({ length: FIX.rows }, (_, i) => (i % 2 ? "x" : "y"));
    const g = withTextGroupData(sheet(full));
    expect(g.values.map((r) => r[1])).toEqual(full.map((c) => (c === "y" ? 0 : 1)));
    expect(g.cat_levels?.[1]).toEqual(["y", "x"]);
  });

  it("offers nothing for a column with no cell at all", () => {
    expect(textGroupColumns(sheet(["", "  ", "nan"]))).toEqual([]);
    expect(textGroupColumns(sheet([]))).toEqual([]);
  });
});
