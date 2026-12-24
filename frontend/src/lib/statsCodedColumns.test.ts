import { describe, expect, it } from "vitest";

import { DEFAULT_PARAMS, buildTestRequest, type TestSelection } from "./statsTests";
import type { StatsTestId } from "./api/statsTests";
import type { DataStruct } from "./types";

// columns: 0 time, 1 status (text codes), 2 group (3 text levels), 3 sex (2 text levels), 4 numeric-looking flag
const data: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [
    [5, 0, 0, 0, 0], [8, 1, 1, 1, 1], [9, 0, 2, 0, 0], [12, 1, 0, 1, 1], [13, 0, 1, 0, 1], [20, 1, 2, 1, 0],
  ],
  labels: ["t", "status", "site", "sex", "flag"],
  units: ["", "", "", "", ""],
  metadata: {},
  cat_levels: { 1: ["dead", "alive"], 2: ["a", "b", "c"], 3: ["F", "M"], 4: ["1", "0"] },
};
const sel = (over: Partial<TestSelection>): TestSelection => ({ x: 0, y: 1, byCol: 2, byCol2: 3, cols: [], groupMode: "columns", ...over });
const build = (id: StatsTestId, s: TestSelection) => buildTestRequest(id, data, s, DEFAULT_PARAMS);

describe("categorical channels in the statistical tests", () => {
  it.each(["kaplan-meier", "roc", "life-distribution"] as const)("refuses a text outcome (%s)", (id) => {
    const out = build(id, id === "roc" ? sel({ x: 1, y: 0 }) : sel({}));
    expect(out).toMatchObject({ ok: false, error: expect.stringContaining("status is a text column") });
  });

  it("reads numeric-looking levels as their numbers, not their codes", () => {
    const out = build("kaplan-meier", sel({ y: 4 }));
    expect(out.ok && (out.request.body as { groups: { event: number[] }[] }).groups[0]!.event).toEqual([1, 0, 1, 0, 0, 1]);
  });

  it("refuses a three-level text predictor and names a two-level coding", () => {
    expect(build("cox-ph", sel({ y: 4, cols: [2] }))).toMatchObject({ ok: false, error: expect.stringContaining("3 levels") });
    const out = build("cox-ph", sel({ y: 4, cols: [3] }));
    expect(out.ok && out.labels).toEqual(["t", "flag", "sex [M = 1, F = 0]"]);
  });
});
