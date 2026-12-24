// The spreadsheet guard against the table it shares with the backend
// (tests/test_csv_safe_table.py): one rule, both sides.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { csvTextCell, neutralizeFormula, tsvCell } from "./csvCell";

const table = JSON.parse(
  readFileSync(join(__dirname, "../../../tests/fixtures/csv_formula_guard.json"), "utf8"),
) as { unchanged: string[]; guarded: string[] };

describe("shared spreadsheet guard table", () => {
  it.each(table.unchanged)("leaves %j unchanged", (text) => {
    expect(neutralizeFormula(text)).toBe(text);
    expect(tsvCell(text)).toBe(text);
    expect(csvTextCell(text)).toBe(/[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  });

  it.each(table.guarded)("guards %j", (text) => {
    expect(neutralizeFormula(text)).toBe(`'${text}`);
  });
});
