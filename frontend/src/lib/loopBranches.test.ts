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
    const h = [209.2, 184.5, 193.9, 185.4, 182, 179, 166.9, 171, 164.1, 179, 161, 154.4, 150.7, 145, 139.3, 138.2, 138.2, 130.9, 132.3, 123.1, 120.1, 123, 114.5, 105.7, 103.2, 102.4, 104.7, 90.8, 86.9, 88.5, 76, 74.7, 76, 70.6, 64.4, 63, 43.3, 56.6, 43.7, 36.5, 41.2, 39.2, 30, 23.2, 24.1, 19.8, 22.3, 15.4, 8.9, 9, -0.9, -8.2, -5.4, -9.4, -17, -23.5, -23, -39.2, -28.9, -33.8, -47.4, -43.7, -52.3, -48.6, -65.2, -64.1, -60.8, -62.8, -81.7, -78.2, -78.5, -86.7, -80.8, -97.4, -94.4, -104.7, -97.7, -108.1, -113.7, -123.7, -112.4, -120.6, -124.6, -126.9, -134.4, -142.9, -147.6, -151.6, -145.8, -162.6, -162.7, -165.4, -167, -169.4, -181.6, -187.8, -184, -182.5, -188.6, -195, -201.4, -194.7, -193.1, -184.3, -187.6, -179.4, -176.5, -169.6, -167, -152.5, -153.3, -149.3, -161.2, -149.5, -146.7, -137.6, -146.3, -126.7, -123.2, -129.9, -124.4, -119.6, -111.8, -105.1, -94.8, -100.9, -92.5, -91.3, -80.1, -80.7, -73.8, -80.8, -72.9, -71.7, -57.2, -57, -57.4, -54, -45.8, -47.2, -44.2, -33.8, -20.9, -29.1, -26.5, -25.3, -22, -9.6, -4.2, -4, 1.5, 4.5, 8.6, 5.1, 13.9, 20.5, 20.5, 25.9, 28.3, 34.5, 43.8, 42.2, 47.3, 55.7, 58.9, 67.6, 54.6, 71.9, 69.8, 76.6, 83.8, 88.9, 92.7, 92.7, 103.2, 98.7, 103.4, 111.6, 109.5, 125.7, 124.6, 133.8, 127.9, 130.3, 136.8, 143.3, 141.4, 149.7, 151.9, 163.3, 157, 168.7, 165.1, 167.7, 172.8, 174.6, 184.7, 192.6, 192.7, 198.8, 207.3];
    expect(splitRuns(h)).toEqual([[0, 100], [100, 201]]);
  });
  // Twin of tests/test_magnetometry_reversals.py: a deliberate reversal under 1 % of the range is a turn.
  it("splits at a small deliberate reversal (60 Oe on a 10 kOe range), which the old 1-5 % clamp merged", () => {
    const down1 = Array.from({ length: 1031 }, (_, i) => 5000 - 5 * i); // 5000 .. -150
    const up = Array.from({ length: 12 }, (_, i) => -150 + 5 * (i + 1)); // back up to -90
    const down2 = Array.from({ length: 982 }, (_, i) => -95 - 5 * i); // -95 .. -5000
    const asc = Array.from({ length: 2000 }, (_, i) => -4995 + 5 * i); // -4995 .. 5000
    const h = [...down1, ...up, ...down2, ...asc];
    expect(splitRuns(h).map(([a]) => a)).toEqual([0, 1030, 1042, 2024]);
  });
  it("a two-step wiggle of a clean sweep is not a turn", () => {
    const down = Array.from({ length: 101 }, (_, i) => 5000 - 25 * i); // 5000 .. 2500, step 25
    const wiggle = [2525, 2550, 2575, 2550, 2525, 2500]; // two steps back up, then on
    const rest = Array.from({ length: 200 }, (_, i) => 2475 - 25 * i); // 2475 .. -2500
    const up = Array.from({ length: 200 }, (_, i) => -2475 + 25 * i);
    const h = [...down.slice(0, 100), ...wiggle.slice(1), ...rest, ...up];
    expect(splitRuns(h).length).toBe(2);
  });
});
