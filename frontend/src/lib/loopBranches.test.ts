// The loop-branch rule reads the sweep the way the backend does (calc.magnetometry.hysteresis_analysis):
// pinned on the shared fixture tests/fixtures/wire/range_domain.json, where the backend
// (tests/test_range_domain_numpy.py) finds both branches in the subset and no descending one in rows 1-41.
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/range_domain.json";
import { loopBranchRefusal, loopBranches, splitRuns } from "./loopBranches";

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
  // Twin of tests/test_magnetometry_loop_numbers.py: field readback jitter is not a reversal, a real turn is.
  it("joins field readback jitter and splits at the real turn, as calc.magnetometry_branches does", () => {
    const h = [-976, -981, -895, -857, -805, -753, -724, -653, -610, -510, -497, -454, -403, -358, -313, -255, -194, -153, -89, -52, 0, 69,
      107, 144, 198, 256, 323, 347, 397, 462, 489, 546, 611, 657, 701, 758, 766, 862, 888, 930, 1003, 958, 895, 837, 800, 749, 717, 659, 602,
      563, 498, 439, 407, 357, 297, 241, 203, 120, 108, 56, -20, -49, -112, -141, -224, -261, -291, -336, -426, -456, -496, -557, -581, -664,
      -696, -763, -783, -850, -904, -971, -980];
    expect(splitRuns(h)).toEqual([[0, 40], [40, 81]]);
    expect(loopBranches(h)).toEqual({ ascending: true, descending: true });
  });
  it("keeps both branches when the jitter is larger than the step, as the backend does", () => {
    const h = [64.1, 53.9, 58.8, 55.9, 55.1, 54.6, 50, 52.5, 50.3, 57.6, 50.5, 48.3, 47.4, 45.7, 43.9, 44.2, 45, 42.5, 43.9, 40.6, 40, 42.1, 39.1, 36, 35.6, 36.1, 37.9, 32.5, 31.5, 33, 28.2, 28.4, 29.8, 28.2, 26.2, 26.3, 18.3, 25, 20.1, 17.7, 20.6, 20.4, 17.1, 14.8, 16.1, 14.9, 16.8, 14.5, 12.4, 13.2, 9.6, 7.1, 9.2, 8.2, 5.6, 3.4, 4.5, -2, 3.4, 2, -3.3, -0.9, -3.9, -1.5, -8.1, -6.8, -4.6, -4.7, -12.3, -10, -9.3, -12.2, -8.8, -15.4, -13.3, -17.1, -13.2, -17, -18.7, -22.4, -16.6, -19.5, -20.5, -20.7, -23.3, -26.3, -27.6, -28.6, -25.3, -31.9, -31.2, -31.6, -31.6, -31.8, -36.5, -38.5, -36, -34.6, -36.5, -38.6, -40.6, -40.4, -42.5, -41.4, -45.6, -44.7, -46.2, -45.9, -47.6, -43.9, -47, -48, -56.1, -53.7, -55.2, -53.9, -60.6, -54.7, -55.9, -61.6, -62, -60.6, -57.9, -55.7, -51.9, -55.4, -52.5, -52.7, -48.5, -49.5, -47.3, -51.2, -48.4, -48.6, -43, -43.7, -44.6, -43.9, -41, -42.4, -41.9, -38, -33.1, -37.5, -37.1, -37.3, -36.7, -32, -30.3, -31, -29.3, -28.8, -27.7, -30.1, -26.9, -24.8, -25.6, -24, -23.6, -21.7, -18.3, -19.8, -18.3, -15.4, -14.7, -11.6, -18.2, -11.3, -13, -10.7, -8.3, -6.8, -5.9, -6.7, -2.8, -5.6, -4.3, -1.4, -3.1, 3.3, 2, 5.4, 1.9, 2.2, 4.3, 6.5, 4.8, 7.8, 8, 12.2, 8.7, 13.1, 10.7, 11.1, 12.6, 12.6, 16.3, 19.1, 18.3, 20.2, 23.3, 21.5, 22.4, 22.4, 20.8, 26.5, 22.5, 28.3, 28, 31.3, 29.9, 29.4, 32.7, 31.9, 33.6, 35.1, 35.7, 36.6, 36.3, 38.6, 35.7, 40.7, 39.6, 45.2, 46.5, 41.1, 46.3, 46.7, 45.9, 50.1, 49.1, 47.5, 51.5, 52.7, 54.2, 52.5, 57.2, 58.5, 55.7, 57.7, 59.8];
    expect(splitRuns(h)).toEqual([[0, 6], [6, 9], [9, 36], [36, 37], [37, 120], [120, 165], [165, 166], [166, 241]]);
  });
});
