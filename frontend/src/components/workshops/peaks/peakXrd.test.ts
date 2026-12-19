import { describe, expect, it } from "vitest";

import { DEFAULT_PEAK_FIND, findOverrides } from "./peakFindParams";
import { fitLines, noPeaksText, refusalFor, scanKind, xLooksLikeTwoTheta, xrdSearchDefault } from "./peakSource";
import { kaFor, planFind, type XrdPrefs } from "./peakXrd";

const LINES = { wavelength_a: 1.540598, alpha2: 1.544426, ka2_ratio: 0.5 };
const XRD = { technique: "xrd.powder", ...LINES };
const ON: XrdPrefs = { doublet: true, anode: "Cu" };

describe("planFind", () => {
  it("sends a powder pattern to the XRD search with the file's lines", () => {
    expect(planFind(XRD, {}, ON)).toEqual({
      path: "/api/peaks/find-xrd", assumed: false,
      extras: { ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 },
    });
  });
  it("tells the search the option is off, keeping the file's lines for the satellites", () => {
    expect(planFind(XRD, {}, { ...ON, doublet: false }).extras).toMatchObject({ doublet: false, ka1_a: 1.540598 });
  });
  it("a file that names one wavelength sends it alone: a monochromated beam, no doublet", () => {
    const p = planFind({ technique: "xrd.powder", wavelength_a: 1.54 }, {}, ON);
    expect(p.extras).toEqual({ wavelength_a: 1.54 });
    expect(p.assumed).toBe(false);
  });
  it("assumes the chosen anode when the file declares nothing, and says so", () => {
    const p = planFind({ technique: "xrd.powder" }, {}, ON);
    expect(p).toEqual({ path: "/api/peaks/find-xrd", extras: { anode: "Cu" }, assumed: true });
    expect(planFind({ technique: "xrd.powder" }, {}, { ...ON, anode: "Co" }).extras).toEqual({ anode: "Co" });
    expect(planFind({ technique: "xrd.powder" }, {}, { ...ON, anode: "off" }).extras).toEqual({});
  });
  it("explicit metadata always beats the assumed anode", () => {
    expect(planFind(XRD, {}, { ...ON, anode: "Co" }).extras).not.toHaveProperty("anode");
  });
  it("keeps the user's find settings and drops the ones the XRD search always sets", () => {
    const over = findOverrides({ ...DEFAULT_PEAK_FIND, snr_threshold: 8, strict_prominence: true });
    expect(planFind(XRD, over, { ...ON, anode: "off", doublet: false }).extras).toMatchObject({ snr_threshold: 8 });
    expect(planFind(XRD, over, ON).extras).not.toHaveProperty("strict_prominence");
  });
  it("leaves other data, rocking curves and the derivative finders on the plain /find", () => {
    expect(planFind({}, {}, ON)).toEqual({ path: "/api/peaks/find", extras: {}, assumed: false });
    expect(planFind({ technique: "xrd.powder", scan_kind: "rocking" }, {}, ON).path).toBe("/api/peaks/find");
    expect(planFind({ technique: "reflectometry", scan_kind: "reflectivity" }, {}, ON).path).toBe("/api/peaks/find");
    expect(planFind({ technique: "xrd.powder" }, { finder: "derivative2", smooth_window: 11 }, ON)).toEqual({
      path: "/api/peaks/find", assumed: false,
      extras: { strict_prominence: true, finder: "derivative2", smooth_window: 11 },
    });
  });
  it("a generic 2θ export gets the powder search by default and by the switch, other generic data does not", () => {
    const twoTheta = { technique: "generic", x_column_name: "2-Theta", x_column_unit: "deg" };
    expect(planFind(twoTheta, {}, ON).path).toBe("/api/peaks/find-xrd");
    expect(planFind({ technique: "generic", x_column_name: "X" }, {}, ON).path).toBe("/api/peaks/find");
    expect(planFind({ technique: "generic", x_column_name: "X" }, {}, { ...ON, search: true }).path).toBe("/api/peaks/find-xrd");
    expect(planFind(twoTheta, {}, { ...ON, search: false }).path).toBe("/api/peaks/find");
  });
});

describe("scan kinds", () => {
  it("reads them off the tags the parsers write", () => {
    expect(scanKind({ technique: "xrd.powder" })).toBe("powder");
    expect(scanKind({ technique: "xrd.powder", scan_kind: "rocking" })).toBe("rocking");
    expect(scanKind({ technique: "xrd.rsm", is2D: true })).toBe("map");
    expect(scanKind({ technique: "reflectometry" })).toBe("reflectivity");
    expect(scanKind({ technique: "generic" })).toBe("other");
  });
  it("refuses a 2-D map with a message and nothing else", () => {
    expect(refusalFor({ technique: "xrd.rsm", is2D: true })).toMatch(/2-D map/);
    expect(refusalFor({ technique: "xrd.powder" })).toBeNull();
  });
  it("2θ names", () => {
    for (const n of ["2-Theta", "2theta", "2θ", "Two Theta", "2 Theta", "2Theta (deg)"]) {
      expect(xLooksLikeTwoTheta({ x_column_name: n, x_column_unit: "deg" })).toBe(true);
    }
    expect(xLooksLikeTwoTheta({ x_column_name: "X" })).toBe(false);
    expect(xLooksLikeTwoTheta({ x_column_name: "Omega", x_column_unit: "deg" })).toBe(false);
    expect(xrdSearchDefault({ technique: "generic", x_column_name: "2theta", x_column_unit: "deg" })).toBe(true);
  });
  it("says there were candidates when none are listed", () => {
    expect(noPeaksText(0)).toBe("No peaks found.");
    expect(noPeaksText(3)).toMatch(/3 candidates were not listed/);
  });
});

describe("kaFor / fitLines", () => {
  it("is the lines when on and null when off", () => {
    expect(kaFor(LINES, true)?.ka2_a).toBe(1.544426);
    expect(kaFor(LINES, false)).toBeNull();
  });
  const info = (doublet: boolean) => ({
    source: { origin: "anode" as const, anode: "Cu", wavelength_a: 1.540598, ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5, doublet },
    ka2: { present: doublet, ratio: 0.4, n: 4 },
  });
  it("fits use what the search used: assumed lines, and none when the data carry no Kα2", () => {
    expect(fitLines(info(true), {}, true)).toEqual({ ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 });
    expect(fitLines(info(false), LINES, true)).toBeNull();
    expect(fitLines(info(true), LINES, false)).toBeNull();
    expect(fitLines(null, LINES, true)?.ka1_a).toBe(1.540598);
    expect(fitLines(null, { ...LINES, scan_kind: "rocking" }, true)).toBeNull();
  });
});
