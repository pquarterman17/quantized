// The screen applies the same table / legend rule as the export (the shared fixture; the export's half: tests/test_table_legend_rule.py).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { LEGEND_COLUMNS, LEGEND_FLOOR_PT, LEGEND_SCALES, LEGEND_SPOTS, TABLE_TEXT_RATIOS } from "./tableLegendRule";

const shared = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/table_legend_rule.json"), "utf8")) as {
  scales: number[]; columns: number[]; legendFloorPt: number; tableTextRatios: number[]; spots: [string, string][];
};

describe("the table / legend rule", () => {
  it("has the export's constants", () => {
    expect([...LEGEND_SCALES]).toEqual(shared.scales);
    expect([...LEGEND_COLUMNS]).toEqual(shared.columns);
    expect(LEGEND_FLOOR_PT).toBe(shared.legendFloorPt);
    expect([...TABLE_TEXT_RATIOS]).toEqual(shared.tableTextRatios);
    expect(LEGEND_SPOTS.map(([loc, spot]) => [loc, spot])).toEqual(shared.spots);
  });
});
