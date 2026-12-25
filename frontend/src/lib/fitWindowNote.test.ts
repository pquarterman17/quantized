import { describe, expect, it } from "vitest";

import { fitWindowNote } from "./fitWindowNote";
import type { Dataset } from "./types";

const ds: Dataset = { id: "d", name: "d", data: { time: [0, 1, 2, 3], values: [[1], [2], [3], [4]], labels: ["a"], units: [""], metadata: {} } };
const spec = { model: "Linear", xKey: null, yKey: 0, range: [0, 1] as [number, number] };

describe("fitWindowNote", () => {
  it("says what the first file's X extent leaves out of this one", () => {
    expect(fitWindowNote(ds, spec)).toMatch(/^2 points outside the recorded fit window/);
  });

  it("is silent when nothing is left out, or the user chose the range", () => {
    expect(fitWindowNote(ds, { ...spec, range: [0, 3] })).toBeNull();
    expect(fitWindowNote(ds, { ...spec, fitRange: { x: [0, 1] } })).toBeNull();
  });
});
