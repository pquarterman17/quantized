import { describe, expect, it } from "vitest";

import { rightDraftErrors, rightDraftOf, rightDraftPatch } from "./statRightAxisEdit";

describe("the Y2 popup draft", () => {
  it("round-trips the saved picks", () => {
    const d = rightDraftOf({ rightCols: [2, 1], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "R" });
    expect(d).toEqual({ cols: [2, 1], from: "-0.1", to: "0.9", step: "0.1", title: "R" });
    expect(rightDraftPatch(d)).toEqual({ rightCols: [1, 2], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "R" });
  });
  it("no column clears all four keys; blank ends and step leave the range automatic", () => {
    expect(rightDraftPatch({ cols: [], from: "1", to: "2", step: "", title: "x" })).toEqual({ rightCols: undefined, rightRange: undefined, rightStep: undefined, rightTitle: undefined });
    expect(rightDraftPatch({ cols: [1], from: "", to: "", step: "", title: " " })).toEqual({ rightCols: [1], rightRange: undefined, rightStep: undefined, rightTitle: undefined });
  });
  it("refuses a lone end, an inverted range, a bad step and too many ticks", () => {
    const base = { cols: [1], from: "0", to: "1", step: "", title: "" };
    expect(rightDraftErrors(base)).toEqual([]);
    expect(rightDraftErrors({ ...base, to: "" })[0]).toMatch(/both/);
    expect(rightDraftErrors({ ...base, to: "-1" })[0]).toMatch(/above/);
    expect(rightDraftErrors({ ...base, step: "0" })[0]).toMatch(/greater than 0/);
    expect(rightDraftErrors({ ...base, from: "", to: "", step: "1" })[0]).toMatch(/needs both/);
    expect(rightDraftErrors({ ...base, step: "0.0001" })[0]).toMatch(/400/);
    expect(rightDraftErrors({ ...base, cols: [], to: "" })).toEqual([]); // nothing on the right: nothing to check
  });
});
