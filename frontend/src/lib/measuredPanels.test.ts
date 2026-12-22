// A SIMS element is drawn through its own measured points in every arrangement that cuts the sheet into panels (facet levels,
// x-break segments): the rows only FILLED for it are `undefined` in its column, so the line joins its measured points and no
// marker, range or error bar is taken from a filled row. The expected columns are written out by hand from the fixture's depths
// (test/simsFixture.ts): N is measured at 0.5, 1, 2.5, 4, 6, 8, 9 and blank outside that range.

import { describe, expect, it } from "vitest";

import { GRID, NY, OY, sims } from "../test/simsFixture";
import { breakPayloads, facetPayloads } from "./facet";
import { buildFacetSpecs } from "./figureSpecFacets";
import type { DataStruct } from "./types";

// A third column "half": 0 for depths up to 4, 1 above, so each level holds seven rows.
const withHalf = (own = true): DataStruct => {
  const d = sims(own).data;
  return { ...d, labels: [...d.labels, "half"], units: [...d.units, ""], values: d.values.map((row, i) => [...row, GRID[i] <= 4 ? 0 : 1]) };
};

describe("facet panels of a SIMS sheet", () => {
  it("leave the rows filled for an element undefined in each level, and keep the measured ones", () => {
    const [low, high] = facetPayloads(withHalf(), 2, null, [0, 1]);
    // depths 0, 0.5, 1, 1.7, 2.5, 3.1, 4: N measured at 0.5, 1, 2.5, 4 (0 is outside its range: not a point), 1.7 and 3.1 are filled
    expect(low.payload.data[1]).toEqual([undefined, NY[0], NY[1], undefined, NY[2], undefined, NY[3]]);
    // O measured at 0, 1.7, 3.1: it is filled at 0.5, 1, 2.5 and 4
    expect(low.payload.data[2]).toEqual([OY[0], undefined, undefined, OY[1], undefined, OY[2], undefined]);
    // depths 5.2, 6, 7.4, 8, 8.6, 9, 10: N measured at 6, 8, 9
    expect(high.payload.data[1]).toEqual([undefined, NY[4], undefined, NY[5], undefined, NY[6], undefined]);
  });

  it("are the very same payloads on an ordinary sheet", () => {
    const own = facetPayloads(withHalf(false), 2, null, [0, 1])[0].payload.data[1];
    expect(own.some((v) => v === undefined)).toBe(false);
  });
});

describe("x-break panels of a SIMS sheet", () => {
  it("leave the rows filled for an element undefined in each segment", () => {
    const [left, right] = breakPayloads(withHalf(), null, [0], [[4.5, 5.5]]); // depths up to 4 | from 5.2
    expect(left.payload.data[1]).toEqual([undefined, NY[0], NY[1], undefined, NY[2], undefined, NY[3]]);
    expect(right.payload.data[1]).toEqual([NY[4], undefined, NY[5], undefined, NY[6], undefined]); // 6, 7.4, 8, 8.6, 9, 10: the gap 4.5 to 5.5 holds depth 5.2
  });
});

describe("the facet export of a SIMS sheet", () => {
  it("names the rows filled for an element in its curve's skip_rows, and leaves an ordinary sheet's request as it was", () => {
    const [low, high] = buildFacetSpecs(withHalf(), 2, null, [0, 1])!;
    // panel-local positions of the filled rows (see the facet test above)
    expect(low.series[0].style?.skip_rows).toEqual([0, 3, 5]); // depth 0 is outside the element's range: not a point either
    expect(low.series[1].style?.skip_rows).toEqual([1, 2, 4, 6]);
    expect(high.series[0].style?.skip_rows).toEqual([0, 2, 4, 6]);
    const plain = buildFacetSpecs(withHalf(false), 2, null, [0, 1])!;
    expect(plain.every((f) => f.series.every((s) => !s.style || !("skip_rows" in s.style)))).toBe(true);
  });
});
