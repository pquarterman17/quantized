// The Graph Builder draws a SIMS element through its own measured points: a line joins them (the rows only filled for it are
// `undefined`), a box or bar takes its values from them alone, and an encoded (Color / Symbol) split keeps each filled row out of
// every series. Numbers are written out from test/simsFixture.ts: N has 7 measured depths and 12 rows with a number.

import { describe, expect, it } from "vitest";

import { GRID, NY, sims } from "../test/simsFixture";
import { encodeSpec } from "./plotEncoding";
import { emptySpec, specToRender, type PlotSpec } from "./plotspec";
import type { Dataset } from "./types";

const ref = (channel: number) => ({ datasetId: "sims", channel });
const withColour = (own = true): Dataset => {
  const d = sims(own);
  // a column "run": 0 for depths up to 4, 1 above, the level a Color pick splits N by
  return { ...d, data: { ...d.data, labels: ["N", "O", "run"], units: ["atoms/cc", "atoms/cc", ""], values: d.data.values.map((row, i) => [...row, GRID[i] <= 4 ? 0 : 1]) } };
};
const spec = (mark: PlotSpec["mark"], extra: Partial<PlotSpec["zones"]> = {}): PlotSpec => ({ ...emptySpec(), mark, zones: { ...emptySpec().zones, x: null, y: [ref(0)], ...extra } });

describe("Graph Builder of a SIMS sheet", () => {
  it("draws N's line through its seven measured points, the other rows joined across", () => {
    const r = specToRender(spec("line"), [sims()]);
    if (r.kind !== "xy") throw new Error("not an xy render");
    const col = r.payload.data[1] as (number | null | undefined)[];
    expect(col.filter((v) => typeof v === "number")).toEqual(NY);
    expect(col.filter((v) => v === null)).toHaveLength(0); // nothing breaks the line
    expect(col).toHaveLength(GRID.length);
  });

  it("is unchanged on an ordinary sheet: N's twelve numbers are all points", () => {
    const r = specToRender(spec("line"), [sims(false)]);
    if (r.kind !== "xy") throw new Error("not an xy render");
    expect((r.payload.data[1] as unknown[]).filter((v) => typeof v === "number")).toHaveLength(12);
  });

  it("takes a box of N from its seven measured values, not twelve", () => {
    const r = specToRender(spec("box"), [sims()]);
    if (r.kind !== "box") throw new Error("not a box render");
    expect(r.boxes[0].n).toBe(7);
    // median of the sorted measured values .2 .5 1 1 4 6 9 (1e18) is the fourth, 1e18
    expect(r.boxes[0].median).toBe(1e18);
  });

  it("splits N by a Color pick over its measured rows only, drawing no filled row as a point", () => {
    const e = encodeSpec(spec("scatter", { color: ref(2) }), [withColour()])!;
    const cols = e.payload.data.slice(1) as (number | null | undefined)[][];
    // run 0 holds depths 0 to 4 (N measured at 0.5, 1, 2.5, 4), run 1 the rest (6, 8, 9)
    expect(cols.map((c) => c.filter((v) => typeof v === "number"))).toEqual([NY.slice(0, 4), NY.slice(4)]);
    const plain = encodeSpec(spec("scatter", { color: ref(2) }), [withColour(false)])!;
    expect((plain.payload.data.slice(1) as unknown[][]).map((c) => c.filter((v) => typeof v === "number").length)).toEqual([6, 6]);
  });
});
