import { describe, expect, it } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { curieWeissHeaderDefaults, curieWeissHeaderNote } from "./curieWeissHeader";

const data = (instrument: Record<string, unknown>, labels = ["DC Moment", "Magnetic Field", "Min. Field", "Max. Field"]): DataStruct => ({
  time: [100, 200], values: [[1, 1000, 999, 1001], [2, 1000, 999, 1001]], labels, units: ["emu", "Oe", "Oe", "Oe"],
  metadata: { instrument },
});

describe("curieWeissHeaderDefaults", () => {
  it("reads mass (mg), molar mass and the file's own field column from an MPMS3 header", () => {
    const d = curieWeissHeaderDefaults(data({ SAMPLE_MASS: "7.2", SAMPLE_MOLECULAR_WEIGHT: "839.24", MOMENT_UNITS: "0" }), 0);
    expect(d).toMatchObject({ massMg: 7.2, molarMass: 839.24, fieldIndex: 1, fieldLabel: "Magnetic Field (Oe)" });
  });
  it("offers nothing the header does not state, and no mass when the moment is not in emu", () => {
    expect(curieWeissHeaderDefaults(data({}), 0)).toMatchObject({ massMg: null, molarMass: null });
    expect(curieWeissHeaderDefaults(data({ SAMPLE_MASS: "7.2", MOMENT_UNITS: "1" }), 0).massMg).toBeNull();
    expect(curieWeissHeaderDefaults(data({ SAMPLE_MASS: "0", SAMPLE_MOLECULAR_WEIGHT: "" }), 0)).toMatchObject({ massMg: null, molarMass: null });
  });
  it("does not pick between field columns it cannot tell apart", () => {
    expect(curieWeissHeaderDefaults(data({}, ["DC Moment", "Min. Field", "Max. Field", "Field Setpoint"]), 0).fieldIndex).toBeNull();
  });
});

describe("curieWeissHeaderNote", () => {
  const header = { massMg: 7.2, molarMass: 839.24, fieldIndex: 1, fieldLabel: "Magnetic Field (Oe)" };
  it("says where each value came from, with the unit assumption", () => {
    const note = curieWeissHeaderNote(header, { massMg: 7.2, molarMass: 839.24, fieldIndex: 1 });
    expect(note).toMatch(/sample mass 7\.2 mg .*mg is assumed/);
    expect(note).toMatch(/molar mass 839\.24 g\/mol/);
    expect(note).toMatch(/applied field Magnetic Field \(Oe\)/);
  });
  it("drops the claim for a value the user changed", () => {
    const note = curieWeissHeaderNote(header, { massMg: 5, molarMass: 839.24, fieldIndex: 1 });
    expect(note).not.toMatch(/sample mass/);
    expect(note).toMatch(/molar mass/);
    expect(curieWeissHeaderNote(header, { massMg: 5, molarMass: 1, fieldIndex: null })).toBe("");
  });
});
