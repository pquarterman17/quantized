import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { kdeCurve, kdePolygon } from "./statMarginalKde";

const FIX = JSON.parse(readFileSync(join(__dirname, "../../../tests/fixtures/wire/stat_marginal_kde.json"), "utf-8")) as {
  values: number[]; index: number[]; grid: number[]; density: number[];
  polygon: Record<"density" | "violin", { length: number; at: number[]; vertices: [number, number][] }>;
  none: number[][];
};

describe("marginal density and violin strips (wire fixture stat_marginal_kde.json, scipy's gaussian_kde)", () => {
  it("the density is scipy's", () => {
    const [grid, dens] = kdeCurve(FIX.values)!;
    FIX.index.forEach((k, j) => {
      expect(grid[k]).toBeCloseTo(FIX.grid[j], 9);
      expect(dens[k]).toBeCloseTo(FIX.density[j], 9);
    });
  });
  it.each(["density", "violin"] as const)("the %s polygon is the fixture's", (kind) => {
    const poly = kdePolygon(kind, FIX.values, kind === "violin" ? 1 : 0, kind === "violin" ? 2 : 1);
    const want = FIX.polygon[kind];
    expect(poly).toHaveLength(want.length);
    want.at.forEach((k, j) => {
      expect(poly[k][0]).toBeCloseTo(want.vertices[j][0], 9);
      expect(poly[k][1]).toBeCloseTo(want.vertices[j][1], 9);
    });
  });
  it("a column with no density draws nothing", () => {
    for (const v of FIX.none) expect(kdePolygon("density", v)).toEqual([]);
  });
});
