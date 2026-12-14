import { describe, expect, it } from "vitest";

import { histXTitle } from "./histXTitle";

describe("histXTitle", () => {
  it("one column keeps its own name (no rule applies)", () => expect(histXTitle([{ label: "A", unit: "nm" }])).toBeUndefined());
  it("columns sharing name and unit keep both", () =>
    expect(histXTitle([{ label: "Thickness", unit: "nm" }, { label: "Thickness", unit: "nm" }])).toBe("Thickness (nm)"));
  it("different names, one unit: Value and the unit", () =>
    expect(histXTitle([{ label: "A", unit: "nm" }, { label: "B", unit: "nm" }, { label: "C", unit: "nm" }])).toBe("Value (nm)"));
  it("different names and units: Value", () => expect(histXTitle([{ label: "A", unit: "nm" }, { label: "B", unit: "K" }])).toBe("Value"));
  it("different names, no units: Value", () => expect(histXTitle([{ label: "A" }, { label: "B" }])).toBe("Value"));
});
