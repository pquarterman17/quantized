// Compare saved fits: which can be ranked together, and the order the answer is shown in.

import { describe, expect, it } from "vitest";

import type { RankResult } from "../../../lib/api/reflectivityLayercheck";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { incomparable, ordered, OTHER_DATA, reproduces, savedReduced, toRankFit } from "./reflWsRank";
import { rankWord } from "./SavedFitsCompare";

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

describe("a saved fit is ranked as it was saved, from the record alone", () => {
  const record = (extra: object = {}): ReflFitRecord =>
    ({
      id: "1",
      seq: 1,
      request: {
        weighting: "dr",
        parameters: [
          { name: "L1.thickness", value: 200, vary: true, min: 150, max: 250 },
          { name: "B.L1.thickness", value: 100, vary: true },
          { name: "scale", value: 1, vary: true },
        ],
        channels: [
          { digest: "a", sample: "S1" },
          { digest: "b", sample: "S2" },
        ],
        graded: [{ layer: 1 }],
        repeats: [{ first: 1, last: 2, count: 10 }],
        ...extra,
      },
      result: { reduced_chi2: 1.13, parameters: [{ name: "L1.thickness", value: 217 }, { name: "B.L1.thickness", value: 88 }, { name: "scale", value: 0.97 }] },
    }) as unknown as ReflFitRecord;
  const built = [{ channel: { q: [0.1], r: [1] } }, { channel: { q: [0.1], r: [1] } }];

  it("starts from the values the fit FOUND, keeping its own limits, second stack, data sets, graded layers and repeats", () => {
    const fit = toRankFit(record(), built);
    expect(fit.parameters.map((p) => [p.name, p.value])).toEqual([["L1.thickness", 217], ["B.L1.thickness", 88], ["scale", 0.97]]);
    expect(fit.parameters[0]).toMatchObject({ min: 150, max: 250, vary: true });
    expect(fit.channels.map((c) => (c as { stack?: string }).stack)).toEqual([undefined, "S2"]);
    expect(fit.graded).toHaveLength(1);
    expect(fit.repeats).toEqual([{ first: 1, last: 2, count: 10 }]);
  });

  it("a ranking that does not find the saved reduced chi-squared again is not trusted", () => {
    expect(reproduces(record(), 1.1301)).toBe(true);
    expect(reproduces(record(), 442.93)).toBe(false);
    expect(savedReduced(record())).toBe(1.13);
  });
});

describe("the ranking's words", () => {
  const row = (state: "best" | "indistinguishable" | "worse", n_free: number, strength: string | null = null, objective = 100) => ({ state, n_free, strength, objective }) as never;
  it("say best, as good with N more fitted values, and worse with its strength", () => {
    expect(rankWord(row("best", 4), 4, 100)).toBe("Best supported");
    expect(rankWord(row("indistinguishable", 7), 4, 100)).toBe("As good, but 3 more fitted values");
    expect(rankWord(row("indistinguishable", 5), 4, 100)).toBe("As good, but 1 more fitted value");
    expect(rankWord(row("worse", 7, "strong", 104), 4, 100)).toBe("No better, with 3 more fitted values"); // longer, not closer
    expect(rankWord(row("worse", 4, "clear", 300), 4, 100)).toBe("Worse (clear)"); // really further from the data
  });
});
