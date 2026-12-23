// Compare saved fits: which can be ranked together, and the order the answer is shown in.

import { describe, expect, it } from "vitest";

import type { RankResult } from "../../../lib/api/reflectivityLayercheck";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { incomparable, ordered, OTHER_DATA } from "./reflWsRank";

const rec = (id: string, digest: string, weighting = "dr"): ReflFitRecord =>
  ({ id, seq: Number(id), request: { weighting, channels: [{ digest }] } }) as unknown as ReflFitRecord;

describe("which saved fits can be compared", () => {
  it("fits of the same points and weighting can; another Q range or weighting cannot, with the reason", () => {
    const a = rec("1", "x");
    expect(incomparable(rec("2", "x"), [a])).toBeNull();
    expect(incomparable(rec("3", "y"), [a])).toBe(OTHER_DATA);
    expect(incomparable(rec("4", "x", "log"), [a])).toBe(OTHER_DATA);
    expect(incomparable(rec("5", "z"), [])).toBeNull(); // nothing ticked yet: anything may start
  });
});

describe("the ranking's order", () => {
  it("shows the simplest supported fit first and the clearly worse ones last", () => {
    const row = (name: string, n_free: number, statistic: number, state: RankResult["ranking"][number]["state"]) =>
      ({ name, n_free, statistic, state, objective: 1, n_points: 100, reduced: 1, behind_best: 0, strength: null, weight: 0.3, converged: true }) as RankResult["ranking"][number];
    const out = ordered({ kind: "quick", warnings: [], seconds: 1, ranking: [row("#1", 9, 0, "best"), row("#2", 6, -1, "indistinguishable"), row("#3", 4, -30, "worse")] });
    expect(out.map((r) => r.name)).toEqual(["#2", "#1", "#3"]);
  });
});
