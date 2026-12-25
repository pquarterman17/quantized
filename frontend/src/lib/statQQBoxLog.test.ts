// On a log value axis the Q-Q box's normality test is of ln(value) (the plot is the log-normal one).

import { describe, expect, it } from "vitest";

import { andersonDarlingA2, qqStatsLines } from "./statQQBox";

// ln(x) is symmetric and short tailed; x itself is strongly skewed.
const LN = [-2, -1.4, -1, -0.7, -0.4, -0.15, 0, 0.15, 0.4, 0.7, 1, 1.4, 2];
const X = LN.map(Math.exp);

describe("qqStatsLines on a log axis", () => {
  it("tests ln(value) and says so", () => {
    const [ad, p] = qqStatsLines(X, ["ad", "p"], "norm", true);
    expect(ad).toBe(`A-D (ln x) = ${Number(andersonDarlingA2(LN).toPrecision(4))}`);
    expect(Number(p.replace("p (ln x) = ", ""))).toBeGreaterThan(0.5);
  });

  it("tests the values themselves on a linear axis", () => {
    const [ad] = qqStatsLines(X, ["ad"], "norm");
    expect(ad).toBe(`A-D = ${Number(andersonDarlingA2(X).toPrecision(4))}`);
  });
});
