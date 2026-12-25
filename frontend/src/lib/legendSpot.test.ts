// The placing rule of a legend box, from the table the export's twin reads too (tests/test_figure_legend_spot.py).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { discBoxes, freeSpot, type Box } from "./legendSpot";

const TABLE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "legend_spot.json"), "utf8")) as {
  cases: { name: string; want: [number, number]; size: [number, number]; region: Box; texts: Box[]; plots: Box[]; gap: number; aside: boolean; spot: [number, number]; covers: number }[];
  disc: { left: number; top: number; side: number; boxes: number[][] };
};

describe("freeSpot", () => {
  it.each(TABLE.cases)("$name", (c) => {
    const [x, y, covers] = freeSpot(c.want, c.size, c.region, c.texts, c.plots, c.gap, c.aside);
    expect([x, y].map((v) => Math.round(v * 1e4) / 1e4)).toEqual(c.spot);
    expect(covers).toBe(c.covers);
  });
});

describe("discBoxes", () => {
  it("cuts the circle as the export does", () => {
    const { left, top, side, boxes } = TABLE.disc;
    discBoxes(left, top, side).forEach((b, i) => b.forEach((v, k) => expect(v).toBeCloseTo(boxes[i]![k]!, 3)));
  });
});
