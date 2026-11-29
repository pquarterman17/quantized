// The loop-branch rule reads the sweep the way the backend does (calc.magnetometry.hysteresis_analysis):
// pinned on the shared fixture tests/fixtures/wire/range_domain.json, where the backend
// (tests/test_range_domain_numpy.py) finds both branches in the subset and no descending one in rows 1-41.
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/range_domain.json";
import { loopBranchRefusal, loopBranches } from "./loopBranches";

describe("loopBranches", () => {
  it("sees both branches in the whole loop and in the X-range subset", () => {
    expect(loopBranches(fixture.hysteresis.h)).toEqual({ ascending: true, descending: true });
    expect(loopBranches(fixture.hysteresis.subsetH)).toEqual({ ascending: true, descending: true });
    expect(loopBranchRefusal(fixture.hysteresis.subsetH)).toBeNull();
  });
  it("sees only the ascending branch in the first half of the sweep, as the backend does", () => {
    expect(loopBranches(fixture.hysteresis.oneBranchH)).toEqual({ ascending: true, descending: false });
    expect(loopBranchRefusal(fixture.hysteresis.oneBranchH)).toBe(
      "The hysteresis range leaves the descending branch of the loop. Coercivity and remanence need both the ascending and the descending branch: widen the range.");
  });
  it("a leading ascending run that starts near zero field is the virgin curve, not a branch", () => {
    const virgin = [0, 50, 100, 150, 200, 100, 0, -100, -200, -100, 0];
    expect(loopBranches(virgin)).toEqual({ ascending: true, descending: true }); // the closing return is ascending
    expect(loopBranches([0, 50, 100, 150, 200, 100, 0, -100, -200])).toEqual({ ascending: false, descending: true });
  });
  it("a single point or none holds no branch", () => {
    expect(loopBranchRefusal([1])).toMatch(/either branch/);
  });
});
