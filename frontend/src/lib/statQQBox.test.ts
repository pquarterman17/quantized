// The Q-Q statistics box: the shared wire fixture (the export's pytest loads the same file), the saved rows' validation.

import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/stat_qq_box.json";
import { adPValue, andersonDarlingA2, cleanQQStats, qqStatsLines, type QQStatRow } from "./statQQBox";

describe("the shared wire fixture", () => {
  it.each(fixture.cases)("$name prints the export's lines", (c) => {
    expect(qqStatsLines(c.obs, c.rows as QQStatRow[], c.dist)).toEqual(c.lines);
  });
  it.each(fixture.cases.filter((c) => c.scipy_a2 !== undefined))("$name: A2 is scipy's, p is the formula's", (c) => {
    expect(andersonDarlingA2(c.obs)).toBeCloseTo(c.scipy_a2!, 8);
    expect(adPValue(c.a2!, c.obs.length)).toBeCloseTo(c.p!, 10);
  });
  it("the published breakpoints (table 4.9: A*2 = 0.752 is the 5 % level)", () => {
    for (const b of fixture.breakpoints) expect(adPValue(b.astar / (1 + 0.75 / 20 + 2.25 / 400), 20)).toBeCloseTo(b.p, 12);
    expect(adPValue(0.752, 1e9)).toBeCloseTo(0.05, 2);
  });
});

it("a far outlier keeps A2 finite, as in the export", () => {
  const obs = [...Array.from({ length: 1999 }, (_, i) => ((i * 37) % 101) / 10), 5000];
  expect(andersonDarlingA2(obs)).toBeCloseTo(725.115774353575, 4);
});

it("saved rows are validated: unknown names dropped, canonical order, nothing left = undefined", () => {
  expect(cleanQQStats(["p", "bogus", "mean", "p"])).toEqual(["mean", "p"]);
  expect(cleanQQStats(["x"])).toBeUndefined();
  expect(cleanQQStats("mean")).toBeUndefined();
});
