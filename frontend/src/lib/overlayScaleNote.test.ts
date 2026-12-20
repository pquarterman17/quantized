import { describe, expect, it } from "vitest";

import { scaleMismatchNote } from "./overlayScaleNote";
import type { Dataset } from "./types";

const sheet = (name: string, ys: number[], label = "Transmittance", unit = ""): Dataset => ({
  id: name, name, data: { time: ys.map((_, i) => i), values: ys.map((y) => [y]), labels: [label], units: [unit], metadata: {} },
});
const curves = (...names: string[]) => names.map((n) => ({ datasetId: n, xKey: null, yKey: 0, label: n }));

describe("scaleMismatchNote", () => {
  it("says a 0-1 curve and a 0-100 curve of one quantity share an axis as stored", () => {
    const note = scaleMismatchNote(curves("benzene", "pac"), [sheet("benzene", [0.1, 0.8]), sheet("pac", [86, 101])]);
    expect(note).toBe("benzene reaches 0.8 but pac reaches 101: they look like 0 to 1 and 0 to 100 (percent) and share one axis as stored; rescale one to compare them");
  });
  it("is silent when the scales agree, or the curves are different quantities", () => {
    expect(scaleMismatchNote(curves("a", "b"), [sheet("a", [0.1, 0.8]), sheet("b", [0.2, 0.9])])).toBe("");
    expect(scaleMismatchNote(curves("a", "b"), [sheet("a", [0.1, 0.8]), sheet("b", [86, 101], "Counts")])).toBe("");
  });
});

describe("scaleMismatchNote stays quiet for quantities that merely differ in size (S19 leftover 9)", () => {
  const note = (a: Dataset, b: Dataset) => scaleMismatchNote(curves(a.name, b.name), [a, b]);
  it("magnetisation of two samples: 0.8 emu beside 120 emu", () => {
    expect(note(sheet("small", [0.1, 0.8], "Moment", "emu"), sheet("big", [30, 120], "Moment", "emu"))).toBe("");
  });
  it("counts and count rates, whatever their sizes", () => {
    expect(note(sheet("weak", [0.2, 0.9], "Intensity", "counts"), sheet("strong", [900, 6000], "Intensity", "counts"))).toBe("");
    expect(note(sheet("weak", [0.2, 0.9], "Intensity", "cps"), sheet("strong", [30, 99], "Intensity", "cps"))).toBe("");
  });
  it("a unitless column too, unless one curve is near 1 and the other near 100", () => {
    expect(note(sheet("a", [0.1, 0.9], "Signal"), sheet("b", [10, 4000], "Signal"))).toBe(""); // 4000 is not a percentage
    expect(note(sheet("a", [0.01, 0.2], "Signal"), sheet("b", [10, 99], "Signal"))).toBe(""); // 0.2 does not fill 0 to 1
  });
  it("still speaks for transmittance in percent beside a fraction, with or without a % unit", () => {
    expect(note(sheet("frac", [0.1, 0.9]), sheet("pct", [10, 99]))).toContain("look like 0 to 1 and 0 to 100");
    expect(note(sheet("frac", [0.1, 0.9], "Transmittance", "%"), sheet("pct", [10, 99], "Transmittance", "%"))).toContain("0 to 100");
  });
});
