import { describe, expect, it } from "vitest";

import { DEFAULT_RATIO, GOLDEN, lockedCounterpart, ratioLabel, resolveSnap } from "./pageSnap";

describe("ratioLabel", () => {
  it("names a standard ratio within 1%, else prints 'x.xx:1'", () => {
    expect(ratioLabel(8, 6)).toBe("4:3");
    expect(ratioLabel(6, 4)).toBe("3:2");
    expect(ratioLabel(10, 5.625)).toBe("16:9");
    expect(ratioLabel(3, 4)).toBe("3:4");
    expect(ratioLabel(5, 5)).toBe("1:1");
    expect(ratioLabel(1.618, 1)).toBe("1.618:1 (golden)");
    expect(ratioLabel(8.04, 6)).toBe("4:3"); // 0.5% off
    expect(ratioLabel(8.5, 6)).toBe("1.42:1"); // 6% off
  });
  it("is null while a side is missing", () => {
    expect(ratioLabel(null, 4)).toBeNull();
    expect(ratioLabel(4, null)).toBeNull();
  });
});

describe("resolveSnap", () => {
  const cur = { width: 6, unit: "in" as const, ratio: null };
  it("a ratio keeps the width and sets the height", () => {
    expect(resolveSnap("ratio:1:1", cur)).toMatchObject({ width: 6, height: 6, setsRatio: true });
    expect(resolveSnap("ratio:4:3", cur)).toMatchObject({ width: 6, height: 4.5 });
    expect(resolveSnap("ratio:16:9", cur)).toMatchObject({ width: 6, height: 3.375 });
    expect(resolveSnap("ratio:golden", cur)!.height).toBeCloseTo(6 / GOLDEN, 3);
    expect(resolveSnap("ratio:3:4", cur)).toMatchObject({ width: 6, height: 8 });
  });
  it("a blank width starts from the default page width", () => {
    expect(resolveSnap("ratio:1:1", { ...cur, width: null })).toMatchObject({ width: 6, height: 6 });
    expect(resolveSnap("ratio:1:1", { ...cur, width: null, unit: "cm" })).toMatchObject({ width: 15.24, height: 15.24 });
  });
  it("a standard size sets the width, the height from the chosen ratio (default 3:2)", () => {
    expect(resolveSnap("size:single", cur)).toMatchObject({ width: 3.5, height: 2.333, setsRatio: false });
    expect(resolveSnap("size:double", { ...cur, ratio: 4 / 3 })).toMatchObject({ width: 7.2, height: 5.4 });
    expect(DEFAULT_RATIO).toBe(1.5);
  });
  it("slide and default carry their own height", () => {
    expect(resolveSnap("size:slide", { ...cur, ratio: 1 })).toMatchObject({ width: 10, height: 5.625 });
    expect(resolveSnap("size:default", cur)).toMatchObject({ width: 6, height: 4 });
  });
  it("converts to the dialog's unit", () => {
    expect(resolveSnap("size:single", { ...cur, unit: "cm" })).toMatchObject({ width: 8.89 });
    expect(resolveSnap("size:single", { ...cur, unit: "px" })).toMatchObject({ width: 336 });
    expect(resolveSnap("size:slide", { ...cur, unit: "mm" })).toMatchObject({ width: 254, height: 142.875 });
  });
  it("is null for an unknown id", () => {
    expect(resolveSnap("nope", cur)).toBeNull();
  });
});

describe("lockedCounterpart", () => {
  it("editing width sets height by the ratio, and the reverse", () => {
    expect(lockedCounterpart("width", 8, 4 / 3)).toBe(6);
    expect(lockedCounterpart("height", 6, 4 / 3)).toBe(8);
  });
});
