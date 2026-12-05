// Turn the cells of a text column into a category column (W17): one level per distinct text, a code per row. The order of the
// levels is the order of the codes, which is the order every reader lists them in (`categoryLevels`); a blank cell is a missing
// value, not a level. Pure: the store half is store/textColumnToCategory.ts.

export type CategoryOrder = "alphabetical" | "appearance";

export interface CategoryColumn {
  /** `levels[code]` is the text of a cell. */
  levels: string[];
  /** One code per row; NaN where the cell is blank. */
  codes: number[];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** The distinct non-blank texts of `cells` in `order` (alphabetical reads 2 before 10), and each row's code. */
export function categoryFromText(cells: readonly (string | null | undefined)[], order: CategoryOrder): CategoryColumn {
  const seen = [...new Set(cells.map((c) => (c == null ? "" : String(c))).filter((c) => c.trim() !== ""))];
  const levels = order === "alphabetical" ? [...seen].sort((a, b) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0)) : seen;
  const index = new Map(levels.map((l, i) => [l, i]));
  return { levels, codes: cells.map((c) => (c == null ? Number.NaN : (index.get(String(c)) ?? Number.NaN))) };
}
