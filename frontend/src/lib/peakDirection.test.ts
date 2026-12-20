import { describe, expect, it } from "vitest";

import { directionNote, isTransmittanceColumn, resolvePeakDirection, signedHeight, splitPoint } from "./peakDirection";

const spec = { technique: "spectroscopy" };

describe("isTransmittanceColumn", () => {
  it("knows a transmittance by its name, whatever the file", () => {
    expect(isTransmittanceColumn("Transmittance", "", spec)).toBe(true);
    expect(isTransmittanceColumn("Transmission", "", spec)).toBe(true);
    expect(isTransmittanceColumn("sample transmission (a.u.)", "", {})).toBe(true);
  });

  it("takes the short forms only in a spectroscopy file", () => {
    expect(isTransmittanceColumn("%T", "", spec)).toBe(true);
    expect(isTransmittanceColumn("T (%)", "", spec)).toBe(true);
    expect(isTransmittanceColumn("T", "%", spec)).toBe(true);
    expect(isTransmittanceColumn("Signal", "%T", spec)).toBe(true);
    expect(isTransmittanceColumn("T (%)", "", {})).toBe(false);
    expect(isTransmittanceColumn("%T", "", { technique: "magnetometry.mvst" })).toBe(false);
  });

  it("never reads a temperature called T as a transmittance", () => {
    expect(isTransmittanceColumn("T", "K", spec)).toBe(false);
    expect(isTransmittanceColumn("T", "", spec)).toBe(false);
    expect(isTransmittanceColumn("Temperature", "K", spec)).toBe(false);
    expect(isTransmittanceColumn("T", "K", { technique: "transport" })).toBe(false);
  });

  it("never goes down for XRD, reflectometry or a map", () => {
    expect(isTransmittanceColumn("Transmission", "", { technique: "xrd.powder" })).toBe(false);
    expect(isTransmittanceColumn("Transmittance", "", { technique: "reflectometry" })).toBe(false);
    expect(isTransmittanceColumn("Transmission", "", { scan_kind: "reflectivity" })).toBe(false);
    expect(isTransmittanceColumn("Transmission", "", { is2D: true })).toBe(false);
  });

  it("leaves an absorbance and a Raman intensity as peaks", () => {
    expect(isTransmittanceColumn("Absorbance", "", spec)).toBe(false);
    expect(isTransmittanceColumn("Rmn Intensity", "", spec)).toBe(false);
  });
});

describe("resolvePeakDirection", () => {
  const data = { labels: ["Absorbance", "Transmission"], units: ["", ""], metadata: spec };

  it("decides per Y column of the same dataset", () => {
    expect(resolvePeakDirection("auto", data, 0).direction).toBe("up");
    const down = resolvePeakDirection("auto", data, 1);
    expect(down).toMatchObject({ direction: "down", auto: true });
    expect(directionNote(down)).toBe("Searching for dips: the column is a transmittance.");
    expect(directionNote(resolvePeakDirection("auto", data, 0))).toBeNull();
  });

  it("obeys an explicit choice over the column", () => {
    expect(resolvePeakDirection("up", data, 1).direction).toBe("up");
    expect(resolvePeakDirection("down", data, 0)).toMatchObject({ direction: "down", auto: false });
    expect(directionNote(resolvePeakDirection("down", data, 0))).toBe("Searching for dips: set to Down.");
  });

  it("treats a missing setting as Automatic and a missing dataset as peaks", () => {
    expect(resolvePeakDirection(undefined, data, 1).direction).toBe("down");
    expect(resolvePeakDirection("auto", null, 0).direction).toBe("up");
  });
});

describe("request helpers", () => {
  it("splits the user's setting off the request fields", () => {
    expect(splitPoint({ point: "down" as const, max_peaks: 3 })).toEqual({ point: "down", rest: { max_peaks: 3 } });
    expect(splitPoint({ max_peaks: 3 }).point).toBe("auto");
  });

  it("gives a dip a negative height", () => {
    expect(signedHeight(0.4, "down")).toBe(-0.4);
    expect(signedHeight(0.4, "up")).toBe(0.4);
  });
});
