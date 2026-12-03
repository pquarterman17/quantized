// The join of a text-category column chart (`lib/originCategoryJoin`): pinned against the Python rule
// (`opju_category_bars.join_series`) by the shared wire fixture, plus the dataset the Stat Stage reads.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { categoryBarState } from "./originBarState";
import { categoryCells, categoryChartData, joinCategories, joinSeries } from "./originCategoryJoin";
import type { Dataset, OriginFigure } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/category_join.json"), "utf-8")) as {
  cases: { name: string; cells: string[][]; y: (number | null)[][]; categories: string[] | null; values: (number | null)[][] | null }[];
};
const nan = (v: number | null) => (v === null ? NaN : v);

describe("joinSeries equals the Python rule (wire fixture)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const got = joinSeries(c.cells, c.y.map((row) => row.map(nan)));
      if (c.categories === null) {
        expect(got).toBeNull();
        return;
      }
      expect(got?.categories).toEqual(c.categories);
      const want = (c.values as (number | null)[][]).map((row) => row.map(nan));
      expect(got?.values).toEqual(want); // vitest's toEqual treats NaN as equal to NaN
    });
  }
  it("is null for no curves", () => expect(joinCategories([])).toBeNull());
});

const book = (name: string, text: Record<string, string[]>, cols: Record<string, number[]> = { B: [1, 2] }): Dataset => ({
  id: name, name,
  data: {
    time: [1, 2], values: [[...Object.values(cols).map((v) => v[0])], [...Object.values(cols).map((v) => v[1])]],
    labels: Object.keys(cols), units: Object.keys(cols).map(() => ""),
    metadata: { origin_book: name, x_column_name: "", origin_column_names: Object.keys(cols), origin_text_columns: text },
  },
});
const fig = (curves: OriginFigure["curves"]): OriginFigure => ({ name: "G", curves, bar_layout: "grouped", bar_categories: true } as OriginFigure);

describe("categoryCells", () => {
  it("trims, drops trailing blanks, refuses a blank inside or a column that is not text", () => {
    const d = book("Bk", { A: [" a ", "b", "", ""], Q: ["a", "", "c"] }).data;
    expect(categoryCells(d, "A")).toEqual(["a", "b"]);
    expect(categoryCells(d, "Q")).toBeNull();
    expect(categoryCells(d, "B")).toBeNull();
  });
});

describe("categoryChartData", () => {
  const curve = (b: string, y = "B", extra = {}) => ({ book: b, x: "A", y, plotType: "column" as const, ...extra });
  it("is null when a book, a Y column, an X text column or an error column is missing", () => {
    const books = [book("Bk", { A: ["a", "b"] })];
    expect(categoryChartData(fig([curve("Bk")]), books)).not.toBeNull();
    expect(categoryChartData(fig([curve("Other")]), books)).toBeNull();
    expect(categoryChartData(fig([curve("Bk", "Z")]), books)).toBeNull();
    expect(categoryChartData(fig([{ ...curve("Bk"), x: "Q" }]), books)).toBeNull();
    expect(categoryChartData(fig([curve("Bk", "B", { yErr: "Z" })]), books)).toBeNull();
    expect(categoryChartData(fig([curve("Bk", "B", { yErr: "B" })]), books)).toBeNull();
    expect(categoryChartData(fig([]), books)).toBeNull();
  });
  it("is null when the lists do not join (a repeat among different lists)", () => {
    const books = [book("Bk", { A: ["a", "a"] }), book("Bk2", { A: ["a", "b"] })];
    expect(categoryChartData(fig([curve("Bk"), curve("Bk2")]), books)).toBeNull();
  });
  it("categoryBarState is empty for any dataset it did not build", () => {
    expect(categoryBarState(fig([]), book("Bk", { A: ["a", "b"] }))).toEqual({});
  });
});
