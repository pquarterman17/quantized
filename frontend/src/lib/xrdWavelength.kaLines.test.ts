import { describe, expect, it } from "vitest";

import { kaLinesFromMetadata } from "./xrdWavelength";

describe("kaLinesFromMetadata", () => {
  it("reads the XRDML lines and ratio", () => {
    expect(kaLinesFromMetadata({ wavelength_a: 1.540598, alpha2: 1.544426, ka2_ratio: 0.48 }))
      .toEqual({ ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.48 });
  });
  it("reads the Bruker lines (no ratio: the backend's 0.5 applies)", () => {
    expect(kaLinesFromMetadata({ alpha1: 1.5406, alpha2: 1.54439, alpha_average: 1.5418 }))
      .toEqual({ ka1_a: 1.5406, ka2_a: 1.54439 });
  });
  it("is null unless both lines are present, plausible and Kα2 is the longer", () => {
    expect(kaLinesFromMetadata(undefined)).toBeNull();
    expect(kaLinesFromMetadata({ wavelength_a: 1.5406 })).toBeNull();
    expect(kaLinesFromMetadata({ alpha_average: 1.5418, alpha2: 1.5444 })).toBeNull();
    expect(kaLinesFromMetadata({ wavelength_a: 1.5444, alpha2: 1.5406 })).toBeNull();
    expect(kaLinesFromMetadata({ wavelength_a: 1.5406, alpha2: 9 })).toBeNull();
  });
  it("drops an implausible ratio instead of sending it", () => {
    expect(kaLinesFromMetadata({ wavelength_a: 1.5406, alpha2: 1.5444, ka2_ratio: 7 }))
      .toEqual({ ka1_a: 1.5406, ka2_a: 1.5444 });
  });
});
