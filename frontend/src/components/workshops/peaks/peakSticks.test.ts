import { describe, expect, it } from "vitest";
import { isStickList, stickNote, widenedNote } from "./peakSource";

describe("a centroided (stick) spectrum with nothing to find", () => {
  const x = [42, 100, 150, 413];
  const y = [5, 90, 40, 100];

  it("names the reason and its tallest sticks by height", () => {
    const note = stickNote({ default_trace: "Scatter" }, x, y, 2);
    expect(note).toMatch(/centroided \(stick\) spectrum/);
    expect(note).toMatch(/4 points/);
    expect(note).toContain("413 (100), 100 (90).");
    expect(note).not.toContain("150");
  });

  it("is never said of a profile spectrum or a 2-D map", () => {
    expect(stickNote({ technique: "spectroscopy.raman" }, x, y)).toBeNull();
    expect(stickNote(undefined, x, y)).toBeNull();
    expect(isStickList({ default_trace: "Scatter", is2D: true })).toBe(false);
  });

  it("skips non-finite heights and an empty trace", () => {
    expect(stickNote({ default_trace: "Scatter" }, [1, 2], [Number.NaN, 3], 5)).toContain("2 (3).");
    expect(stickNote({ default_trace: "Scatter" }, [], [])).toBeNull();
  });
});

describe("widenedNote", () => {
  it("says the limit was widened and to what", () => {
    expect(widenedNote(40, 120)).toBe(
      "No narrow peak was found, so the width limit was widened from 40 to 120 to list a broad band.",
    );
  });
});
