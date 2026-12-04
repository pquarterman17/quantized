import { describe, expect, it } from "vitest";

import { radarModel } from "./radarModel";
import type { Dataset } from "./types";

const NAMES = ["North", "East", "South", "West", "Up"];
function sheet(extra: Partial<Dataset> = {}, n = 5): Dataset {
  return {
    id: "r", name: "r.dat",
    data: {
      time: Array.from({ length: n }, (_v, k) => k + 1), values: Array.from({ length: n }, (_v, k) => [k + 1, 10 - k]),
      labels: ["A", "B"], units: ["m", ""], metadata: { x_category_labels: Array.from({ length: n }, (_v, k) => NAMES[k] ?? `S${k}`) },
    },
    ...extra,
  } as Dataset;
}

describe("radarModel", () => {
  it("names the spokes from the text X column, in full", () => {
    const m = radarModel(sheet(), null, {}, { kind: "radar" });
    expect(m.names).toEqual(NAMES);
    expect(m.curves.map((c) => c.name)).toEqual(["A (m)", "B"]);
    expect(m.note).toBeNull();
  });
  it("a legend rename replaces the whole name", () => {
    expect(radarModel(sheet(), null, { 0: "Alpha" }, { kind: "radar" }).curves[0].name).toBe("Alpha");
  });
  it("an excluded row drops its spoke and the plot says so", () => {
    const m = radarModel(sheet({ excludedRows: [1] }), null, {}, { kind: "radar" });
    expect(m.names).toEqual(["North", "South", "West", "Up"]);
    expect(m.g.n).toBe(4);
    expect(m.note).toMatch(/1 row left out/);
  });
  it("a row window narrows the spokes and the note counts only rows the window kept out of the filter, not the window", () => {
    const m = radarModel(sheet(), null, {}, { kind: "radar" }, { from: 0, to: 3 });
    expect(m.g.n).toBe(4);
    expect(m.note).toBeNull();
  });
  it("refuses more than 60 spokes and fewer than 3, saying why", () => {
    expect(radarModel(sheet({}, 61), null, {}, { kind: "radar" }).refusal).toMatch(/at most 60/);
    expect(radarModel(sheet({}, 2), null, {}, { kind: "radar" }).refusal).toMatch(/at least 3/);
    expect(radarModel(sheet({}, 60), null, {}, { kind: "radar" }).refusal).toBeNull();
  });
  it("a missing cell is no place, not zero", () => {
    const s = sheet();
    s.data.values[2][0] = Number.NaN;
    const m = radarModel(s, null, {}, { kind: "radar" });
    expect(m.curves[0].places[2]).toBeNull();
    expect(m.curves[1].places[2]).not.toBeNull();
  });
  it("a long name is kept whole (wrapping is the painter's)", () => {
    const s = sheet();
    (s.data.metadata.x_category_labels as string[])[0] = "A very long spoke name that must not be cut";
    expect(radarModel(s, null, {}, { kind: "radar" }).names[0]).toBe("A very long spoke name that must not be cut");
  });
});
