// A title Origin hides is the blank label; everything unproven stays "" (the data-derived label). F-330.

import { describe, expect, it } from "vitest";

import { resolveSecondaryAxis } from "./axisspec";
import { axisTitleLabel, rightTitleLabel, titleHidden } from "./originHiddenTitles";
import { BLANK_TITLE, isBlankTitle } from "./sharedAxisTitle";

describe("axisTitleLabel", () => {
  it("is the layer's decoded text when it has one, hidden flag or not", () => {
    expect(axisTitleLabel("x", { x_title: "Field (T)" })).toBe("Field (T)");
    expect(axisTitleLabel("x", { x_title: "Field (T)", x_title_hidden: true })).toBe("Field (T)");
  });
  it("is blank for a proven-hidden title with no text", () => {
    expect(axisTitleLabel("y", { y_title: "", y_title_hidden: true })).toBe(BLANK_TITLE);
    expect(axisTitleLabel("y", { y_title_hidden: true })).toBe(BLANK_TITLE);
  });
  it("is auto (empty) for everything unproven: a shown placeholder, an undecoded title, no flag", () => {
    expect(axisTitleLabel("x", { x_title: "" })).toBe("");
    expect(axisTitleLabel("x", {})).toBe("");
    expect(axisTitleLabel("x", { y_title_hidden: true })).toBe(""); // another axis' flag proves nothing here
  });
  it("a title shared by layers is blank only when EVERY layer proves it hidden", () => {
    const hidden = { x_title: "", x_title_hidden: true };
    expect(axisTitleLabel("x", hidden, hidden)).toBe(BLANK_TITLE);
    expect(axisTitleLabel("x", hidden, { x_title: "" })).toBe("");
    expect(axisTitleLabel("x", hidden, { x_title: "Shown" })).toBe("");
  });
});

describe("rightTitleLabel", () => {
  it("prefers y2_title, then y_title (the double-Y apply reads y_title alone)", () => {
    expect(rightTitleLabel({ y2_title: "R", y_title: "L" })).toBe("R");
    expect(rightTitleLabel({ y_title: "L" })).toBe("L");
    expect(rightTitleLabel({ y2_title: "R", y_title: "L" }, false)).toBe("L"); // the double-Y apply keeps its y_title first
    // ... and reads the shown right-axis object when the left one holds no text (F-1462, cleaned_data Graph6)
    expect(rightTitleLabel({ y2_title: "R", y_title: "", y_title_hidden: true }, false)).toBe("R");
  });
  it("is blank only when BOTH right-axis objects are proven hidden", () => {
    expect(rightTitleLabel({ y_title_hidden: true, y2_title_hidden: true })).toBe(BLANK_TITLE);
    expect(rightTitleLabel({ y2_title_hidden: true })).toBe("");
    expect(rightTitleLabel({ y_title_hidden: true })).toBe("");
  });
});

it("titleHidden is true only for a literal true", () => {
  expect(titleHidden({ x_title_hidden: true }, "x")).toBe(true);
  expect(titleHidden({}, "x")).toBe(false);
});

it("isBlankTitle: null and one space draw no title; empty, undefined and text do", () => {
  expect([null, BLANK_TITLE].map(isBlankTitle)).toEqual([true, true]);
  expect(["", undefined, "x", "  "].map(isBlankTitle)).toEqual([false, false, false, false]);
});

it("the export's secondary axis keeps a blank title, still derives an empty one", () => {
  const spec = { keys: [1], lim: null, scale: null, step: null, fmt: null };
  const primary = { scale: "linear" as const, fmt: { mode: "auto" as const, digits: 2 } };
  expect(resolveSecondaryAxis([0, 1], { ...spec, label: BLANK_TITLE }, primary)?.label).toBe(BLANK_TITLE);
  expect(resolveSecondaryAxis([0, 1], { ...spec, label: "  " }, primary)?.label).toBeNull();
  expect(resolveSecondaryAxis([0, 1], { ...spec, label: " R " }, primary)?.label).toBe("R");
});
