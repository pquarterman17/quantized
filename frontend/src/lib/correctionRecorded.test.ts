// BUG-044: every mass / volume normalisation the app sends or exports is a saved one, and replays as recorded.

import { afterEach, describe, expect, it, vi } from "vitest";

import { applyCorrections } from "./api";
import { missingNormalisation } from "./correctionRecorded";
import { makeStep, pipelineToPython } from "./pipeline";

const DATA = { time: [0], values: [[1]], labels: ["M"], units: ["emu"], metadata: {} };
const sent: unknown[] = [];
vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
  sent.push(JSON.parse(init.body).params);
  return new Response(JSON.stringify(DATA), { headers: { "content-type": "application/json" } });
}));
afterEach(() => { sent.length = 0; });

describe("recorded magnetometry corrections", () => {
  it("are sent with momentColumns 'recorded', and an explicit choice or a plain correction is left alone", async () => {
    await applyCorrections({ dataset: DATA, params: { isMag: true, momentUnit: "emu/g", sampleMass: 2 } });
    await applyCorrections({ dataset: DATA, params: { isMag: true, momentColumns: "moment" } });
    await applyCorrections({ dataset: DATA, params: { xOff: 1 } });
    expect(sent).toEqual([
      { isMag: true, momentUnit: "emu/g", sampleMass: 2, momentColumns: "recorded" },
      { isMag: true, momentColumns: "moment" },
      { xOff: 1 },
    ]);
  });

  it("export the same way", () => {
    const script = pipelineToPython([
      makeStep("import", "Import a.csv", "", { name: "a.csv" }),
      makeStep("correction", "Corrections", "", { params: { isMag: true, momentUnit: "emu/g", sampleMass: 2 }, bg: null }),
    ]);
    expect(script).toContain('"momentColumns": "recorded"');
  });

  it("say when the record divides by a mass it never had", () => {
    expect(missingNormalisation({ isMag: true, momentUnit: "emu/g" })).toBe("emu/g not applied: no sampleMass was recorded");
    expect(missingNormalisation({ isMag: true, momentUnit: "emu/g", sampleMass: 2 })).toBeNull();
    expect(missingNormalisation({ isMag: true, momentUnit: "A·m²" })).toBeNull();
  });
});
