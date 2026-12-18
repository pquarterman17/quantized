// The X title of a graph overlaying sheets with different X columns (linkedCurves' assembly).
import { describe, expect, it } from "vitest";

import { overlayXTitle, sharedAxisTitle } from "./sharedAxisTitle";

describe("overlayXTitle", () => {
  it("one quantity (or the same one twice) reads once, with its unit", () => {
    expect(overlayXTitle([["Time", "s"], ["Time", "s"]])).toEqual(["Time", "s"]);
    expect(overlayXTitle([])).toEqual(["", ""]);
  });
  it("one shared unit: one title with it", () => {
    expect(overlayXTitle([["T", "K"], ["Temperature", "K"]])).toEqual(["T, Temperature", "K"]);
    expect(overlayXTitle([["a", "K"], ["b", "K"], ["c", "K"]])).toEqual(["a, b, …", "K"]);
  });
  it("units differ: each name (unit), duplicates dropped, two then an ellipsis", () => {
    expect(overlayXTitle([["Time", "s"], ["2theta", "deg"]])).toEqual(["Time (s) / 2theta (deg)", ""]);
    expect(overlayXTitle([["Time", "s"], ["x", ""], ["2theta", "deg"], ["x", ""]])).toEqual(["Time (s) / x / …", ""]);
  });
});

describe("sharedAxisTitle maxGroups", () => {
  const s = [{ label: "A", unit: "V" }, { label: "B", unit: "" }, { label: "C", unit: "K" }];
  it("lists every unit group by default and ends in an ellipsis past the cap", () => {
    expect(sharedAxisTitle(s)).toBe("A (V) / B / C (K)");
    expect(sharedAxisTitle(s, false, 2)).toBe("A (V) / B / …");
  });
});
