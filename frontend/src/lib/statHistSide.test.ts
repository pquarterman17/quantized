// Side-by-side histogram geometry: the canvas rule equals the export's, both pinned to `tests/fixtures/wire/stat_sidehist.json`
// (the Python half is `tests/test_stat_side_hist.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { HIST_SIDE_RULE, sideGeometry } from "./statHistSide";

const HERE = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(HERE, "..", "..", "..", "tests", "fixtures", "wire", "stat_sidehist.json"), "utf-8")) as {
  rule: { cluster: number; fill: number };
  response: { edges: number[]; series: { counts: number[] }[] };
  geometry: { bars: number[][][]; y_max: number };
  hand: { edges: number[]; series: { counts: number[] }[]; bars: number[][][] };
};

const countsOf = (s: { counts: number[] }[]) => s.map((x) => x.counts);

describe("side-by-side histogram geometry", () => {
  it("is the fixture's rule", () => {
    expect(HIST_SIDE_RULE).toEqual(FX.rule);
  });

  it("matches the hand-worked bin: three bars of 0.9 in a bin of 3", () => {
    const g = sideGeometry(FX.hand.edges, countsOf(FX.hand.series));
    g.bars.forEach((row, k) => row.forEach((b, i) => b.forEach((v, j) => expect(v).toBeCloseTo(FX.hand.bars[k][i][j], 9))));
  });

  it("matches the Python geometry on the shared fixture", () => {
    const g = sideGeometry(FX.response.edges, countsOf(FX.response.series));
    expect(g.bars.length).toBe(FX.geometry.bars.length);
    g.bars.forEach((row, k) => row.forEach((b, i) => b.forEach((v, j) => expect(v).toBeCloseTo(FX.geometry.bars[k][i][j], 9))));
    expect(g.y_max).toBe(FX.geometry.y_max);
  });
});
