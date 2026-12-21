import { describe, expect, it } from "vitest";

import { hiddenTitleStyles } from "./originHiddenTitles";
import { labelFor, readTitleLook, titleHidden, withLook } from "./titleLook";
import { portableTitleStyles, turnedBox } from "./titleLookCss";
import { fontStyleOrNull } from "./plotviewDecor";

describe("readTitleLook", () => {
  it("reads key by key: a damaged key is absent, its neighbours stay", () => {
    expect(readTitleLook({ family: "DejaVu Serif", color: "red", rot: 9999, hide: "yes", al: "c", dx: 3, dy: 0, extra: 1 })).toEqual({ family: "DejaVu Serif", dx: 3 });
    expect(readTitleLook({ family: "a;b/c", color: "#ABCDEF", rot: -45, hide: true, al: "r", dx: 1e9 })).toEqual({ color: "#abcdef", rot: -45, hide: true, al: "r" });
    for (const junk of [null, undefined, 5, "x", [1]]) expect(readTitleLook(junk)).toEqual({});
  });

  it("travels through the eager sanitizer and is validated where it is read", () => {
    const kept = fontStyleOrNull({ size: 14, look: { rot: 30, bogus: 1 } });
    expect(kept?.size).toBe(14);
    expect(readTitleLook(kept?.look)).toEqual({ rot: 30 });
    expect(fontStyleOrNull({ look: 5 })).toBeUndefined();
  });
});

describe("hidden", () => {
  it("is the mark in the label: one rule, a stale switch under typed text changes nothing", () => {
    expect(titleHidden(" ")).toBe(true);
    expect(titleHidden(null)).toBe(true);
    expect(titleHidden("Field")).toBe(false);
    expect(titleHidden("")).toBe(false);
    expect(titleHidden("  ")).toBe(false); // two spaces trim to automatic, as always
  });
  it("labelFor writes the mark while hidden and takes it out when shown", () => {
    expect(labelFor("Field", false)).toBe(" ");
    expect(labelFor(" ", true)).toBe("");
    expect(labelFor("Field", true)).toBe("Field");
  });
});

describe("withLook", () => {
  it("drops an emptied look and an emptied style, and an angle equal to the axis' own", () => {
    const s = withLook({ size: 12 }, { rot: 90 }, "y");
    expect(s).toEqual({ size: 12 });
    expect(withLook(undefined, { rot: 0 }, "y")).toEqual({ look: { rot: 0 } });
    expect(withLook({ look: { hide: true } }, { hide: undefined })).toBeUndefined();
  });
});

describe("a copied Format", () => {
  it("carries the look but not Show title", () => {
    expect(portableTitleStyles({ x: { bold: true, look: { color: "#112233", hide: true } }, y: { look: { hide: true } } })).toEqual({ x: { bold: true, look: { color: "#112233" } } });
    expect(portableTitleStyles({ x: { look: { rich: "<u>a</u>b", rot: 5 } } })).toEqual({ x: { look: { rot: 5 } } });
  });
});

describe("hiddenTitleStyles (the importer)", () => {
  it("sets the switch for a hidden label and clears a stale one", () => {
    const next = hiddenTitleStyles({ y: { look: { hide: true } }, x: { size: 14 } }, { x: " ", y: "Load", y2: undefined });
    expect(next).toEqual({ x: { size: 14, look: { hide: true } } });
  });
});

it("turnedBox", () => {
  const b = turnedBox(100, 10, 90);
  expect(b.w).toBeCloseTo(10);
  expect(b.h).toBeCloseTo(100);
  expect(turnedBox(100, 10, 0)).toEqual({ w: 100, h: 10 });
});
