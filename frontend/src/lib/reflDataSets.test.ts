import { describe, expect, it } from "vitest";

import { crossLook, groupDataSets, refl1dStem, spinName } from "./reflDataSets";

const e = (id: string, fileName: string, fileId = fileName, sample?: string) => ({ id, fileId, fileName, ...(sample ? { sample } : {}) });

describe("grouping cross sections into data sets", () => {
  it("one file with several spin columns is one data set", () => {
    const g = groupDataSets([e("a", "pnr.dat", "f1"), e("b", "pnr.dat", "f1"), e("c", "other.dat", "f2")]);
    expect(g.map((x) => x.members)).toEqual([["a", "b"], ["c"]]);
  });
  it("refl1d's .datA to .datD with one stem and one sample id are one data set", () => {
    const names = ["fe.refl.datA", "fe.refl.datB", "fe.refl.datC", "fe.refl.datD"];
    const g = groupDataSets(names.map((n, i) => e(`c${i}`, n)));
    expect(g).toHaveLength(1);
    expect(g[0].name).toBe("fe");
    expect(g[0].members).toHaveLength(4);
  });
  it("the same stem fitted against another sample is another data set, and another stem is another", () => {
    const g = groupDataSets([e("1", "fe.refl.datA", "x", "S1"), e("2", "fe.refl.datD", "y", "S1"), e("3", "fe.refl.datA", "z", "S2"), e("4", "co.refl.datA", "w", "S1")]);
    expect(g.map((x) => x.members)).toEqual([["1", "2"], ["3"], ["4"]]);
  });
  it("a user's own grouping wins, both ways", () => {
    const g = groupDataSets([e("1", "fe.refl.datA"), e("2", "fe.refl.datD"), e("3", "other.dat")], { "2": "mine", "3": "mine" });
    expect(g.map((x) => x.members)).toEqual([["1"], ["2", "3"]]);
    expect(g[1].name).toBe("mine");
  });
  it("recognises only the four parts", () => {
    expect(refl1dStem("a.datE")).toBeNull();
    expect(refl1dStem("run.refl.datB")).toBe("run");
    expect(refl1dStem("plain.dat")).toBeNull();
  });
});

describe("the look of a cross section", () => {
  it("++ is filled and solid, -- is open and thinner", () => {
    expect(crossLook("+")).toMatchObject({ shape: "circle", hollow: false, dash: [] });
    expect(crossLook("-")).toMatchObject({ shape: "circle", hollow: true });
    expect(crossLook("-").width).toBeLessThan(crossLook("+").width);
    expect(crossLook(null)).toEqual(crossLook("+"));
  });
  it("the four are different in black and white: no two share a shape, fill and dash", () => {
    const keys = (["+", "-", "+-", "-+"] as const).map((s) => JSON.stringify([crossLook(s).shape, crossLook(s).hollow, crossLook(s).dash]));
    expect(new Set(keys).size).toBe(4);
    expect(new Set((["+", "-", "+-", "-+"] as const).map((s) => crossLook(s).glyph)).size).toBe(4);
  });
  it("names a spin", () => {
    expect([spinName("+"), spinName("-"), spinName("+-"), spinName(null)]).toEqual(["++", "--", "+-", ""]);
  });
});
