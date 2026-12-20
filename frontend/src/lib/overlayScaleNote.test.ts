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
