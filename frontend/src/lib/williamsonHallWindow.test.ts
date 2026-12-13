import { describe, expect, it } from "vitest";

import {
  parseWilliamsonHallWindow, williamsonHallInWindow, williamsonHallWindowOf, williamsonHallWindowProblem, williamsonHallWindowRefusal,
  williamsonHallWindowSummary, williamsonHallWindowText,
} from "./williamsonHallWindow";

const rows = [30, 38.5, 43.2, 50.5, 62].map((twoTheta) => ({ twoTheta, fwhm: 0.2 }));

describe("williamsonHallWindow", () => {
  it("keeps the loaded peaks with From <= 2θ <= To (both ends inclusive), in order", () => {
    expect(williamsonHallInWindow(rows, { from: 38.5, to: 50.5 }).map((r) => r.twoTheta)).toEqual([38.5, 43.2, 50.5]);
    expect(williamsonHallInWindow(rows, { from: 50 }).map((r) => r.twoTheta)).toEqual([50.5, 62]);
    expect(williamsonHallInWindow(rows, { to: 38.5 }).map((r) => r.twoTheta)).toEqual([30, 38.5]);
    expect(williamsonHallInWindow(rows, undefined)).toHaveLength(5);
  });

  it("typed boxes: blank = no end, neither = no window, text that is not a number is named", () => {
    expect(williamsonHallWindowOf("", "")).toBeUndefined();
    expect(williamsonHallWindowOf(" 40 ", "")).toEqual({ from: 40 });
    expect(williamsonHallWindowProblem("4x", "")).toMatch(/From \(4x\) is not a number/);
    expect(williamsonHallWindowProblem("50", "40")).toMatch(/From \(50\) must be below its To \(40\)/);
    expect(williamsonHallWindowProblem("40", "50")).toBe("");
  });

  it("refuses fewer than 2 peaks inside, with the n of m sentence; never widens", () => {
    expect(williamsonHallWindowRefusal(rows, { from: 40, to: 51 })).toBe("");
    expect(williamsonHallWindowRefusal(rows, { from: 55 })).toBe("peaks with 2θ in ≥ 55°: 1 of 5: Williamson–Hall needs at least 2 peaks. Widen the 2θ window or clear it.");
    expect(williamsonHallWindowRefusal(rows, undefined)).toBe("");
  });

  it("words", () => {
    expect(williamsonHallWindowText({ from: 30, to: 50.5 })).toBe("[30, 50.5]°");
    expect(williamsonHallWindowSummary(3, 5, { from: 30, to: 50.5 })).toBe("peaks with 2θ in [30, 50.5]°: 3 of 5");
    expect(williamsonHallWindowSummary(1, 1, undefined)).toBe("1 peak");
  });

  it("a recorded window is parsed strictly: absent is none, anything malformed is null (the result is then refused)", () => {
    expect(parseWilliamsonHallWindow(undefined)).toBeUndefined();
    expect(parseWilliamsonHallWindow({ from: 1, to: 2 })).toEqual({ from: 1, to: 2 });
    for (const bad of [{}, { from: 3, to: 3 }, { from: "1" }, { from: 1, extra: 2 }, [1, 2], "x", { from: NaN }]) expect(parseWilliamsonHallWindow(bad), JSON.stringify(bad)).toBeNull();
  });
});
