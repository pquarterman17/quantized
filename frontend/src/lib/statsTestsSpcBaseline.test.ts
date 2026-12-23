import { describe, expect, it } from "vitest";

import type { FrozenLimitSet } from "./api/statsTestsSpc";
import { DEFAULT_PARAMS, type TestParams, type TestSelection } from "./statsTests";
import { buildSpcRequest, DEFAULT_SPC, restoreSpc, spcSettings } from "./statsTestsSpc";
import { baselineRequest, DEFAULT_SPC_BASELINE, freezeLimits, restoreSpcBaseline } from "./statsTestsSpcBaseline";
import type { DataStruct } from "./types";

const SET: FrozenLimitSet = {
  version: 1, revision: 2, chart: "xbar-r", center: 11.94, sigma_hat: 1.6257, dispersion_mean: 3.2, estimator: "e", limits: "l", constants: "c",
  baseline: { start: 0, stop: 4, n_subgroups: 4, subgroup_sizes: [3, 5, 4, 5] }, source: {},
};
// 7 observations in two subgroups of different size (a subgroup column), so unequal sizes reach the request
const data: DataStruct = {
  time: [1, 1, 1, 2, 2, 2, 2], values: [[1, 1], [2, 1], [3, 1], [4, 2], [5, 2], [6, 2], [7, 2]].map((r) => [r[0], r[1]]),
  labels: ["x", "g"], units: ["", ""], metadata: {},
};
const sel = { x: 0, y: 1, cols: [0], byCol: 1, byCol2: 1, groupMode: "columns" } as TestSelection;
const tp = (baseline: typeof DEFAULT_SPC_BASELINE): TestParams => ({ ...DEFAULT_PARAMS, spc: { ...DEFAULT_SPC, chart: "xbar-r", subgroupMode: "column", baseline } });

const X = { name: "x", unit: "" };
const FROM = { id: "d1", name: "Run A", measured: X, revision: "f1", grouping: "by column g", rows: "" };

describe("baseline request", () => {
  it("is empty when off and for non-X-bar charts", () => {
    expect(baselineRequest(DEFAULT_SPC_BASELINE, "xbar-r", X)).toEqual({ fields: {} });
    expect(baselineRequest({ ...DEFAULT_SPC_BASELINE, mode: "rows" }, "imr", X)).toEqual({ fields: {} });
  });
  it("converts 1-based inclusive subgroups to [start, stop) and bumps the revision", () => {
    expect(baselineRequest({ mode: "rows", from: 1, to: 4, frozen: null }, "xbar-s", X)).toEqual({ fields: { baseline: [0, 4], limit_revision: 1 } });
    expect(baselineRequest({ mode: "rows", from: 3, to: 9, frozen: SET }, "xbar-r", X)).toEqual({ fields: { baseline: [2, 9], limit_revision: 3 } });
  });
  it("refuses a one-subgroup baseline, a missing frozen set and a frozen set for another chart", () => {
    expect("error" in baselineRequest({ mode: "rows", from: 4, to: 4, frozen: null }, "xbar-r", X)).toBe(true);
    expect("error" in baselineRequest({ mode: "frozen", from: 1, to: 2, frozen: null }, "xbar-r", X)).toBe(true);
    expect("error" in baselineRequest({ mode: "frozen", from: 1, to: 2, frozen: SET }, "xbar-s", X)).toBe(true);
    expect(baselineRequest({ mode: "frozen", from: 1, to: 2, frozen: SET, applied: X }, "xbar-r", X)).toEqual({ fields: { frozen_limits: { ...SET, applied_to: { ...X, how: "confirmed" } } } });
  });
});

describe("through the SPC request builder", () => {
  it("sends unequal subgroups and the baseline fields", () => {
    const out = buildSpcRequest("control-chart", data, sel, tp({ mode: "rows", from: 1, to: 2, frozen: null }));
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.request).toMatchObject({ id: "control-chart", body: { subgroups: [[1, 2, 3], [4, 5, 6, 7]], baseline: [0, 2] } });
  });
  it("a frozen mode without a set is a plain refusal, not a request", () => {
    const out = buildSpcRequest("control-chart", data, sel, tp({ mode: "frozen", from: 1, to: 2, frozen: null }));
    expect(out.ok).toBe(false);
  });
});

describe("freezing and restoring", () => {
  it("freeze records the dataset and row scope and switches to Phase II", () => {
    const b = freezeLimits({ mode: "rows", from: 1, to: 4, frozen: null }, SET, FROM);
    expect(b.mode).toBe("frozen");
    expect(b.frozen?.source).toEqual({ dataset_id: "d1", dataset_name: "Run A", row_scope: "subgroups 1-4", revision: "f1", grouping: "by column g" });
    expect(b.frozen?.revision).toBe(2);
  });
  it("a saved result keeps the frozen set across restore; absent -> default; invalid -> null", () => {
    const saved = JSON.parse(JSON.stringify({ ...DEFAULT_SPC, baseline: { mode: "frozen", from: 1, to: 4, frozen: SET } }));
    expect(restoreSpc(saved)?.baseline.frozen).toEqual(SET);
    const { baseline: _b, ...old } = DEFAULT_SPC;
    void _b;
    expect(restoreSpc(old)?.baseline).toEqual(DEFAULT_SPC_BASELINE); // a result saved before baselines reopens
    expect(restoreSpcBaseline({ mode: "bogus", from: 1, to: 2, frozen: null })).toBeNull();
    expect(restoreSpcBaseline({ mode: "frozen", from: 1, to: 2, frozen: { version: 1, center: "x" } })).toBeNull();
  });
  it("result settings name the baseline and the frozen revision", () => {
    const rows = spcSettings("control-chart", tp({ mode: "frozen", from: 1, to: 4, frozen: { ...SET, source: { dataset_name: "Run A", row_scope: "subgroups 1-4" } } }));
    expect(rows.find(([k]) => k === "Baseline (Phase II)")?.[1]).toMatch(/r2.*Run A \(subgroups 1-4\)/);
  });
});
