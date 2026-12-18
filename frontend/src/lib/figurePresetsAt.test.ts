import { describe, expect, it } from "vitest";

import { presetLabel, presetLabelAt } from "./figurePresets";
import { pageSizeCm } from "./pageSizeFields";

describe("presetLabelAt", () => {
  it("keeps the preset's own label at its size, within rounding", () => {
    expect(presetLabelAt("default", [15.24, 10.16])).toBe(presetLabel("default"));
    expect(presetLabelAt("default", [15.3, 10.1])).toBe(presetLabel("default"));
    expect(presetLabelAt("default", null)).toBe(presetLabel("default"));
  });
  it("reads Custom once the figure is another size (3.5 in wide after Snap to)", () => {
    expect(presetLabelAt("default", [8.9, 6])).toBe("Custom (8.9 × 6 cm) · Default");
  });
  it("an unknown id shows as itself", () => {
    expect(presetLabelAt("future", [1, 1])).toBe("future");
  });
});

describe("pageSizeCm", () => {
  it("converts the dialog's width / height / unit; blank is the preset's size", () => {
    expect(pageSizeCm({ width: 3.5, height: 2.5, unit: "in" })).toEqual([3.5 * 2.54, 2.5 * 2.54]);
    expect(pageSizeCm({ width: "", height: "", unit: "in" })).toBeNull();
    expect(pageSizeCm({ width: 10, height: 5, unit: "cm" })).toEqual([10, 5]);
  });
});
