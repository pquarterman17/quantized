// The polygon ROI's outline against the table the vector export asserts too
// (tests/fixtures/wire/map_polygon_outline.json, tests/test_map_polygon_outline.py).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { polygonRing, type Vertex } from "./roiPolygon";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "map_polygon_outline.json"), "utf8"),
) as { cases: { name: string; points: Vertex[]; ring: Vertex[] | null }[] };

describe("polygonRing", () => {
  it.each(F.cases)("$name", (c) => {
    const got = polygonRing(c.points);
    if (c.ring === null) expect(got).toBeNull();
    else {
      expect(got).toHaveLength(c.ring.length);
      got!.forEach((v, i) => {
        expect(v[0]).toBeCloseTo(c.ring![i]![0], 12);
        expect(v[1]).toBeCloseTo(c.ring![i]![1], 12);
      });
    }
  });
  it("refuses a vertex that is not a finite number", () => {
    expect(polygonRing([[0, 0], [1, 0], [NaN, 1]])).toBeNull();
  });
});
