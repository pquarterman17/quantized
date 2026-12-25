// A damaged entry in a saved list is reported, and a newer file says what it is.

import { describe, expect, it } from "vitest";

import { parseWorkspace, WORKSPACE_FORMAT } from "./workspace";

const doc = (extra: object) => JSON.stringify({ format: WORKSPACE_FORMAT, version: 4, datasets: [], ...extra });

describe("damaged and newer files", () => {
  it("names the entries it could not read", () => {
    const ws = parseWorkspace(doc({ savedPlotSpecs: [{ nonsense: true }], collections: [7, 8] }));
    expect(ws.migrationWarnings).toContain("1 saved graph entry could not be read; saving over this file would remove it");
    expect(ws.migrationWarnings).toContain("2 collection entries could not be read; saving over this file would remove them");
  });

  it.each([
    ["editableFigures", "1 figure entry"],
    ["savedSampleProfiles", "1 sample profile entry"],
    ["savedRecodeMappings", "1 recode mapping entry"],
    ["projectNotes", "1 project note entry"],
    ["analysisResults", "a saved analysis result"],
  ])("says so for %s", (key, words) => {
    const { migrationWarnings } = parseWorkspace(doc({ [key]: [{ nonsense: true }] }));
    expect(migrationWarnings).toHaveLength(1);
    expect(migrationWarnings[0]).toContain(`${words} could not be read`);
  });

  it("counts an entry its reader already named once", () => {
    const { migrationWarnings } = parseWorkspace(doc({ editableFigures: [{ schema: "quantized.figure", version: 99, id: "f" }] }));
    expect(migrationWarnings).toHaveLength(1);
    expect(migrationWarnings.join()).not.toContain("entry could not be read");
  });

  it("names a report entry with no id", () => {
    expect(parseWorkspace(doc({ reports: [{ nonsense: true }] })).migrationWarnings).toEqual(["a saved report entry could not be read and was dropped"]);
  });

  it("says a newer version came from a newer release", () => {
    expect(() => parseWorkspace(doc({ version: 99 }))).toThrow("unsupported project file version: 99 (saved by a newer release of Quantized)");
  });
});
