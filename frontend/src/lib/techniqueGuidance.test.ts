import { describe, expect, it } from "vitest";

import { askCandidates, chipLabel } from "./techniqueGuidance";
import type { Dataset } from "./types";

function ds(meta: Record<string, unknown> = {}, extra: Partial<Dataset> = {}, units = ["emu"], labels = ["Moment"]): Dataset {
  return {
    id: "d1",
    name: "a.dat",
    importedAt: "2026-12-25T00:00:00Z",
    data: { time: [1, 2], values: [[1], [2]], labels, units, metadata: { x_column_name: "Field", x_column_unit: "Oe", ...meta } },
    ...extra,
  };
}

describe("chipLabel", () => {
  it("says Unknown until the import or the user has said", () => {
    expect(chipLabel(ds())).toBe("Unknown");
    expect(chipLabel(ds({ technique: "xrd.powder" }))).toBe("XRD");
    expect(chipLabel(ds({ technique: "reflectometry" }))).toBe("Reflectivity");
  });
  it("shows the user's correction over the import", () => {
    expect(chipLabel(ds({ technique: "xrd.powder", technique_override: "transport" }))).toBe("Transport");
    expect(chipLabel(ds({ technique_override: "generic" }))).toBe("General");
  });
});

describe("askCandidates", () => {
  it("asks when nothing is recorded and the columns suggest a technique", () => {
    expect(askCandidates(ds()).map((c) => c.technique)).toEqual(["magnetometry.mvsh"]);
  });
  it("never asks once the technique is recorded or answered", () => {
    expect(askCandidates(ds({ technique: "magnetometry.mvsh" }))).toEqual([]);
    expect(askCandidates(ds({ technique_override: "generic" }))).toEqual([]);
  });
  it("never asks about a data set the app made: only file and pasted data carry importedAt", () => {
    expect(askCandidates(ds({}, { importedAt: undefined }))).toEqual([]);
  });
  it("does not ask without evidence, or about previews and derived sheets", () => {
    expect(askCandidates(ds({ x_column_name: "t", x_column_unit: "s" }, {}, ["V"], ["Signal"]))).toEqual([]);
    expect(askCandidates(ds({}, { derivedFrom: {} as Dataset["derivedFrom"] }))).toEqual([]);
    expect(askCandidates(ds({}, { pending: {} as Dataset["pending"] }))).toEqual([]);
    expect(askCandidates(undefined)).toEqual([]);
  });
});
