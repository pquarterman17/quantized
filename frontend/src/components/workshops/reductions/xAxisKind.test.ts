import { describe, expect, it } from "vitest";

import { detectFftXAxis, rangeLabel } from "./xAxisKind";

const d = (xLabel: string, xUnit: string) => detectFftXAxis({ xLabel, xUnit });

describe("detectFftXAxis", () => {
  it("names 2θ in degrees, Q per Å and Q per nm", () => {
    expect(d("2-Theta", "deg")).toBe("two_theta_deg");
    expect(d("2θ", "°")).toBe("two_theta_deg");
    expect(d("2Theta", "")).toBe("two_theta_deg");
    expect(d("Qz", "1/Ang")).toBe("q_inv_angstrom");
    expect(d("Q", "Å⁻¹")).toBe("q_inv_angstrom");
    expect(d("Q (1/Å)", "1/Å")).toBe("q_inv_angstrom");
    expect(d("q_z", "A^-1")).toBe("q_inv_angstrom");
    expect(d("Qz", "nm⁻¹")).toBe("q_inv_nm");
    expect(d("Q", "1/nm")).toBe("q_inv_nm");
  });

  it("refuses everything else, including another angle and an unlabeled reciprocal length", () => {
    expect(d("Omega", "deg")).toBeNull();
    expect(d("Phi", "deg")).toBeNull();
    expect(d("Temperature", "K")).toBeNull();
    expect(d("x", "")).toBeNull();
    expect(d("", "1/Å")).toBeNull();
    expect(d("d-spacing", "1/Å")).toBeNull();
    expect(d("Sequence", "1/Å")).toBeNull();
  });

  it("labels the range fields for the axis", () => {
    expect(rangeLabel("two_theta_deg", "min")).toBe("2θ min (°)");
    expect(rangeLabel("q_inv_nm", "max")).toBe("Q max (nm⁻¹)");
    expect(rangeLabel("q_inv_angstrom", "min")).toBe("Q min (Å⁻¹)");
  });
});
