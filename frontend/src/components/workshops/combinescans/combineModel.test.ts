import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { buildParams, combineInput, defaultChannels, NOTHING_TYPED, typedProblem, withTyped, type Row } from "./combineModel";
import { combineParamsOf, DEFAULT_COMBINE_OPTIONS } from "../../../lib/transformCombine";

const set = (metadata: Record<string, unknown>, errorOn: number[] = []): Dataset =>
  ({
    id: "a", name: "a",
    data: { time: [1], labels: ["R", "dR", "Theta"], units: ["", "", "deg"], values: [[1, 0.1, 0.2]], metadata },
    errorRoles: errorOn.map((target) => ({ channel: 1, target, axis: "y", side: "both" })),
  }) as unknown as Dataset;

describe("the columns ticked when Combine scans opens", () => {
  it("leaves out a column with neither error bars nor a count time", () => {
    expect(defaultChannels([set({}, [0])], ["R", "Theta"])).toEqual(["R"]);
  });

  it("keeps every column of counted scans, and every column when none can be told apart", () => {
    expect(defaultChannels([set({ counting_time: 1 }, [0])], ["R", "Theta"])).toEqual(["R", "Theta"]);
    expect(defaultChannels([set({})], ["R", "Theta"])).toEqual(["R", "Theta"]);
  });
});

describe("typed values that cannot be used", () => {
  it("the recorded settings say that scales go on top of the conversion between percent and R", () => {
    const { params } = buildParams([row({ fit: false, scale: "100" })], DEFAULT_COMBINE_OPTIONS, ["I"])!;
    expect(params).toMatchObject({ unitsConverted: true, specs: [{ scale: 100 }] });
    expect(combineParamsOf(JSON.parse(JSON.stringify(params))), "a saved step keeps that").toEqual(params);
    const { unitsConverted: _, ...older } = params;
    expect(combineParamsOf(JSON.parse(JSON.stringify(older))), "and an older one does not get it").toEqual(older);
  });
  const row = (over: Partial<Row> = {}): Row => ({ id: "a", name: "a.csv", role: "scan", exposure: "", scale: "", fit: true, bg: "none", ...over });
  it("a scale with Fit off must be a number above 0: blank, 0, negative and text are refused, never fitted instead", () => {
    for (const scale of ["", " ", "0", "-2", "abc", "1,5"]) expect(typedProblem([row({ fit: false, scale })], NOTHING_TYPED, false), scale).toMatch(/^a\.csv: /);
    expect(typedProblem([row({ fit: false, scale: "0.97" })], NOTHING_TYPED, false)).toBeNull();
    expect(typedProblem([row({ scale: "abc" })], NOTHING_TYPED, false), "fitted: the text is not used").toBeNull();
  });
  it("a count time that is not a number is refused, not replaced by the file's", () => {
    for (const exposure of ["10 s", "0", "-1"]) expect(typedProblem([row({ exposure })], NOTHING_TYPED, false)).toMatch(/count time/);
    expect(typedProblem([row({ exposure: "10" })], NOTHING_TYPED, false)).toBeNull();
  });
  it("a direct beam and a background factor that are not numbers are refused", () => {
    expect(typedProblem([row()], { ...NOTHING_TYPED, directBeam: "3,000,000" }, false)).toMatch(/direct beam "3,000,000"/);
    expect(typedProblem([row()], { ...NOTHING_TYPED, directBeam: "3e6" }, false)).toBeNull();
    const withBg = [row({ bg: "b" }), row({ id: "b", role: "background" })];
    expect(typedProblem(withBg, { ...NOTHING_TYPED, bgFactor: "x" }, false)).toMatch(/background factor/);
    expect(typedProblem([row()], { ...NOTHING_TYPED, bgFactor: "x" }, false), "no background: not used").toBeNull();
    expect(withTyped(DEFAULT_COMBINE_OPTIONS, { directBeam: "3e6", bgFactor: "0.5" })).toMatchObject({ divideBy: 3e6, bgFactor: 0.5 });
  });
});

describe("the rows a scan puts in", () => {
  it("leaves excluded rows out, as Save does", () => {
    const ds = { id: "a", name: "a", data: { time: [1, 2, 3], labels: ["I"], units: ["cps"], values: [[5], [9], [7]], metadata: {} }, excludedRows: [1] } as unknown as Dataset;
    expect(combineInput(ds).data.time).toEqual([1, 3]);
    expect(combineInput(ds).data.values).toEqual([[5], [7]]);
  });
});
