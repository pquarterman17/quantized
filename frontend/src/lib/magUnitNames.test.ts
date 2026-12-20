import { describe, expect, it } from "vitest";

import fixture from "./__fixtures__/normalizationUnits.json";
import { canonicalMagUnit, isKnownMagUnit, magnetizationToAm, magUnitBasis, OUTPUT_PER_EMU, RAW_MOMENT_TO_EMU } from "./magUnitNames";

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
