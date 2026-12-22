import { describe, expect, it } from "vitest";

import { B2SLD, MAG_UNIT_LABEL, MU0, perAngstromSq, showMagSld, SLD_PER_KAM, storeMagSld } from "./reflMagUnit";

describe("the magnetic SLD unit", () => {
  it("uses refl1d's own factor", () => {
    expect(B2SLD).toBe(2.31604654);
  });
  it("converts by an independent calculation: 1 kA/m is 1.2566e-3 T, which scatters like 2.9104e-3 x 10^-6 Å⁻²", () => {
    expect(MU0 * 1e3).toBeCloseTo(1.2566370614e-3, 10);
    expect(SLD_PER_KAM).toBeCloseTo(2.9104e-3, 7);
    // a layer with a magnetic SLD of 2e-6 Å⁻² is 687 kA/m
    expect(showMagSld(2e-6, "kam")).toBeCloseTo(2 / 2.9104e-3, 1);
    expect(showMagSld(2e-6, "kam")).toBeCloseTo(687.2, 0);
  });
  it("emu/cm³ and kA/m are the same number; the SLD unit is the stored value times a million", () => {
    expect(showMagSld(1.5e-6, "emu")).toBe(showMagSld(1.5e-6, "kam"));
    expect(showMagSld(1.5e-6, "sld")).toBeCloseTo(1.5, 12);
  });
  it("round trips and never changes the stored number", () => {
    for (const u of ["sld", "emu", "kam"] as const) expect(storeMagSld(showMagSld(3.3e-6, u) as number, u)).toBeCloseTo(3.3e-6, 18);
    expect(perAngstromSq("sld")).toBe(1e6);
  });
  it("leaves a gap a gap", () => {
    expect(showMagSld(null, "kam")).toBeNull();
    expect(showMagSld(Number.NaN, "kam")).toBeNaN();
  });
  it("names every unit", () => {
    expect(Object.values(MAG_UNIT_LABEL)).toEqual(["10⁻⁶ Å⁻²", "emu/cm³", "kA/m"]);
  });
});
