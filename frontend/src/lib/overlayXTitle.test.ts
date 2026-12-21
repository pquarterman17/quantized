// The X title of a graph overlaying sheets with different X columns (linkedCurves' assembly).
import { describe, expect, it } from "vitest";

import { sharedAxisTitle } from "./sharedAxisTitle";
import { overlayXTitle } from "./overlayXTitle";

describe("overlayXTitle", () => {
  it("one quantity (or the same one twice) reads once, with its unit", () => {
    expect(overlayXTitle([["Time", "s"], ["Time", "s"]])).toEqual(["Time", "s"]);
    expect(overlayXTitle([])).toEqual(["", ""]);
  });
  it("one shared unit: one title with it", () => {
    expect(overlayXTitle([["T", "K"], ["Temperature", "K"]])).toEqual(["T, Temperature", "K"]);
    expect(overlayXTitle([["a", "K"], ["b", "K"], ["c", "K"]])).toEqual(["a, b, c", "K"]);
    expect(overlayXTitle([["a", "K"], ["b", "K"], ["c", "K"], ["d", "K"]])).toEqual(["a, b, c, d", "K"]); // short: all listed
    expect(overlayXTitle([["Temperature A", "K"], ["Temperature B", "K"], ["Temperature C", "K"], ["Temperature D", "K"]])).toEqual(["4 columns", "K"]);
  });
  it("units differ: each name (unit), duplicates dropped, a long list counted", () => {
    expect(overlayXTitle([["Time", "s"], ["2theta", "deg"]])).toEqual(["Time (s) / 2theta (deg)", ""]);
    expect(overlayXTitle([["Time", "s"], ["x", ""], ["2theta", "deg"], ["x", ""]])).toEqual(["Time (s) / x / 2theta (deg)", ""]);
    expect(overlayXTitle([["Time", "s"], ["Field", "Oe"], ["Temperature", "K"], ["2theta", "deg"]])).toEqual(["4 columns", ""]);
  });
});

describe("sharedAxisTitle maxGroups", () => {
  const s = [{ label: "A", unit: "V" }, { label: "B", unit: "" }, { label: "C", unit: "K" }];
  it("lists every unit group by default and counts the rest past the cap, never an ellipsis", () => {
    expect(sharedAxisTitle(s)).toBe("A (V) / B / C (K)");
    expect(sharedAxisTitle(s, false, 2)).toBe("A (V) / B / +1 more");
  });
});
