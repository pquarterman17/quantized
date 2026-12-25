import { describe, expect, it } from "vitest";

import { pairErrorMaps } from "./stackErrorPairing";

const L = (...names: string[]) => names.map((name, i) => ({ id: `l${i}`, name }));
const C = (...names: string[]) => names.map((name, i) => ({ id: `c${i}`, name }));

describe("pairErrorMaps", () => {
  it("pairs _err, _sigma and d suffixes, ignoring case and extensions", () => {
    const out = pairErrorMaps(L("T300.dat", "T350", "T400"), C("T300_ERR.dat", "T350_sigma", "T400d"));
    expect(out).toEqual({ l0: "c0", l1: "c1", l2: "c2" });
  });
  it("keeps the decimals of a value in the name: only an extension with a letter is ignored", () => {
    expect(pairErrorMaps(L("T_1.5", "T_2.5.dat"), C("T_1.5_err", "T_2.5_err.dat"))).toEqual({ l0: "c0", l1: "c1" });
  });
  it("pairs nothing where the match is ambiguous", () => {
    const out = pairErrorMaps(L("T300", "T350"), C("T300_err", "T300_sigma", "T350_err"));
    expect(out).toEqual({ l1: "c2" });
  });
  it("gives an error map claimed by two layers to neither", () => {
    const out = pairErrorMaps(L("T300.dat", "T300.txt"), C("T300_err"));
    expect(out).toEqual({});
  });
  it("does not pair a name that merely starts the same", () => {
    const out = pairErrorMaps(L("T30"), C("T300_err", "T30x_err", "T30_other", "T30"));
    expect(out).toEqual({});
  });
});

describe("pairErrorMaps on gridded names", () => {
  const g = (n: string) => `${n} \u00b7 grid Linear`;
  it("pairs maps named exactly as gridding makes them", () => {
    const out = pairErrorMaps(
      L(g("m300.csv"), g("m400.csv")),
      C(g("m300_err.csv"), g("m400d.csv")),
    );
    expect(out).toEqual({ l0: "c0", l1: "c1" });
  });
  it("pairs neither when two suffixes both match", () => {
    const out = pairErrorMaps(L(g("m350.csv")), C(g("m350_err.csv"), g("m350_sigma.csv")));
    expect(out).toEqual({});
  });
  it("strips every suffix gridding can write, and only those", () => {
    expect(pairErrorMaps(L("a \u00b7 variance Kriging logXY"), C("a_err \u00b7 variance Kriging logXY"))).toEqual({ l0: "c0" });
    expect(pairErrorMaps(L("a \u00b7 grid Linear"), C("a_err \u00b7 grid Other"))).toEqual({});
  });
});
