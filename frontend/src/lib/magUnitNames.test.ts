import { describe, expect, it } from "vitest";

import fixture from "./__fixtures__/normalizationUnits.json";
import { canonicalFieldUnit, canonicalMagUnit, FIELD_TO_OE, isKnownFieldUnit, isKnownMagUnit, magnetizationToAm, magUnitBasis, OUTPUT_PER_EMU, RAW_MOMENT_TO_EMU } from "./magUnitNames";

describe("magnetometry unit names", () => {
  it("answer the list the backend answers", () => {
    for (const [spelling, canonical] of fixture.unit_spellings as [string, string | null][]) {
      if (canonical === null) expect(isKnownMagUnit(spelling), spelling).toBe(false);
      else expect(canonicalMagUnit(spelling), spelling).toBe(canonical);
    }
  });
  it("carry the backend's tables", () => {
    expect(RAW_MOMENT_TO_EMU).toEqual(fixture.raw_moment_to_emu);
    expect(OUTPUT_PER_EMU).toEqual(fixture.output_per_emu);
  });
  it("tell milli from mega, and refuse a lower-case unit with no prefix meaning", () => {
    expect(canonicalMagUnit("mAm2")).toBe("mA·m²");
    expect(canonicalMagUnit("MAm2")).toBe("MA·m²");
    expect(RAW_MOMENT_TO_EMU["mA·m²"]).toBe(1); // 1 mA·m² = 1 emu
    expect(RAW_MOMENT_TO_EMU["MA·m²"]).toBe(1e9);
    expect(isKnownMagUnit("ma m2")).toBe(false);
  });
  it("knows the basis and the A/m of a volume unit (hand numbers)", () => {
    expect(magUnitBasis("emu/cc")).toBe("volume");
    expect(magUnitBasis("memu")).toBe("none");
    expect(magUnitBasis("cts")).toBeNull();
    expect(magnetizationToAm("emu/cm3")).toBe(1e3);
    expect(magnetizationToAm("kA/m")).toBe(1e3);
    expect(magnetizationToAm("A/m")).toBe(1);
    expect(magnetizationToAm("MA/m")).toBe(1e6);
    expect(magnetizationToAm("emu/g")).toBeNull();
  });
});

describe("field units (mirror of calc/magnetometry_units.py)", () => {
  // Oe per one of each unit, by its definition: 1 G = 1 Oe, 1 T = 1e4 G, 1 A/m = 4 pi / 1e3 Oe.
  it.each([["Oe", 1], ["kOe", 1e3], ["G", 1], ["kG", 1e3], ["mT", 10], ["T", 1e4], ["µT", 1e-2], ["A/m", 4 * Math.PI / 1e3], ["kA/m", 4 * Math.PI]])(
    "%s is %d Oe", (unit, oe) => { expect(FIELD_TO_OE[unit]).toBeCloseTo(oe, 12); },
  );
  it.each([["koe", "kOe"], ["gauss", "G"], ["tesla", "T"], ["uT", "µT"], ["kA m^-1", "kA/m"]])("%s reads as %s", (spelled, canonical) => {
    expect(canonicalFieldUnit(spelled)).toBe(canonical);
  });
  it.each(["g", "kg", "MT", "furlong", ""])("%j is no field unit", (unit) => { expect(isKnownFieldUnit(unit)).toBe(false); });
});
