import { describe, expect, it } from "vitest";

import { angleLabel, polarCaption, polarWire, radiusPlace, readPolarOptions, resolvePolar, screenAngle } from "./polarOptions";
import { niceTicks } from "./niceTicks";
import { radiusNorm } from "./polar";
import { sanitizePlotView } from "./plotviewRead";
import { featuresV046Rc3WouldDrop } from "./workspaceForwardCompatV11";

describe("readPolarOptions: a saved value is validated when it is read", () => {
  it("keeps a well-formed set", () => {
    const o = { clockwise: true, zero: 30, step: 30, rFrom: -2, rTo: 8, rStep: 2, rLog: true, rLabelAt: 0 };
    expect(readPolarOptions(o)).toEqual(o);
    expect(readPolarOptions({ rLabelAt: "off" })).toEqual({ rLabelAt: "off" });
  });
  it("drops every field that is the wrong type, out of range or an unknown word", () => {
    const bad = { clockwise: "yes", zero: 400, step: 0, rFrom: "1", rTo: Infinity, rStep: -1, rLog: 1, rLabelAt: "side", unit: "turns", labelUnit: 1 };
    expect(readPolarOptions(bad)).toEqual({});
    expect(readPolarOptions(null)).toEqual({});
    expect(readPolarOptions([1])).toEqual({});
    expect(readPolarOptions({ step: 361 })).toEqual({});
  });
  it("drops a rim at or under the centre, and the defaults it need not keep", () => {
    expect(readPolarOptions({ rFrom: 5, rTo: 5 })).toEqual({ rFrom: 5 });
    expect(readPolarOptions({ zero: 0, step: 45, rLabelAt: 90, clockwise: false })).toEqual({});
  });
  it("the angle's unit and the label unit are saved options; any other word is dropped", () => {
    expect(readPolarOptions({ unit: "rad", labelUnit: "rad" })).toEqual({ unit: "rad", labelUnit: "rad" });
    expect(readPolarOptions({ unit: "deg", labelUnit: "gon" })).toEqual({});
  });
  it("survives the workspace sanitizer untouched and a non-object is dropped there", () => {
    expect(sanitizePlotView({ polar: { zero: 90 } }).polar).toEqual({ zero: 90 });
    expect(sanitizePlotView({ polar: "x" }).polar).toBeUndefined();
    expect(sanitizePlotView({}).polar).toBeUndefined();
  });
});

describe("resolvePolar", () => {
  it("is the canvas as it was when nothing is set", () => {
    const g = resolvePolar(undefined, [2, 9]);
    expect(g).toMatchObject({ sign: 1, zero: 0, stepDeg: 45, rFrom: 2, rTo: 9, rLog: false, labelAt: 90 });
    expect(g.rTicks).toEqual(niceTicks(2, 9));
    for (const v of [2, 3.3, 9, 1, 12]) expect(radiusPlace(g, v)).toBe(radiusNorm(v, 2, 9));
    expect(screenAngle(g, 123)).toBe(123);
    expect(polarWire(g)).toEqual({});
    expect(polarCaption()).toBe("angle (°)  ·  radius = value");
  });
  it("turns the angle: clockwise from the top", () => {
    const g = resolvePolar({ clockwise: true, zero: 90 }, [0, 1]);
    expect(screenAngle(g, 0)).toBe(90); // zero at the top
    expect(screenAngle(g, 90)).toBe(0); // 90 degrees clockwise is the right
    expect(polarWire(g)).toEqual({ theta_direction: "cw", theta_zero_deg: 90 });
  });
  it("a typed centre may be negative; a rim at or under it is not applied", () => {
    expect(resolvePolar({ rFrom: -2, rTo: 6 }, [1, 3])).toMatchObject({ rFrom: -2, rTo: 6 });
    const g = resolvePolar({ rFrom: 5 }, [1, 3]); // the data's own rim is under the typed centre
    expect(g.rFrom).toBe(5);
    expect(g.rTo).toBeGreaterThan(5);
  });
  it("rings: a typed step, the decades of a log axis, round numbers otherwise", () => {
    expect(resolvePolar({ rFrom: 0, rTo: 10, rStep: 2.5 }, [0, 1]).rTicks).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(resolvePolar({ rLog: true, rFrom: 0.5, rTo: 500 }, [0, 1]).rTicks).toEqual([1, 10, 100]);
  });
  it("a log axis needs a positive centre: without one it is not applied", () => {
    expect(resolvePolar({ rLog: true }, [0, 5]).rLog).toBe(false);
    expect(resolvePolar({ rLog: true }, [0.5, 5]).rLog).toBe(true);
    const g = resolvePolar({ rLog: true, rFrom: 1, rTo: 100 }, [0, 1]);
    expect(radiusPlace(g, 10)).toBeCloseTo(0.5, 12);
    expect(radiusPlace(g, 0)).toBeNull(); // no place for it: a break in the line
    expect(radiusPlace(g, -3)).toBeNull();
    expect(radiusPlace(g, 1e6)).toBe(1); // clamped to the rim
    expect(polarWire(g)).toEqual({ r_scale: "log" });
  });
  it("the labels: where they stand, or none", () => {
    expect(resolvePolar({ rLabelAt: 0 }, [0, 1]).labelAt).toBe(0);
    expect(resolvePolar({ rLabelAt: "off" }, [0, 1]).labelAt).toBeNull();
    expect(polarWire(resolvePolar({ rLabelAt: "off" }, [0, 1]))).toEqual({ r_label_deg: "off" });
    expect(polarWire(resolvePolar({ rLabelAt: 0 }, [0, 1]))).toEqual({ r_label_deg: 0 });
  });
  it("spoke labels", () => {
    expect(angleLabel(270)).toBe("270°");
  });
});

describe("radianLabel", () => {
  it("names an angle as a fraction of pi where a denominator up to 12 does, else in radians to 3 digits", () => {
    const l = (d: number) => angleLabel(d, true);
    expect([0, 30, 45, 60, 90, 120, 135, 180, 270, 330].map(l)).toEqual(["0", "π/6", "π/4", "π/3", "π/2", "2π/3", "3π/4", "π", "3π/2", "11π/6"]);
    expect([22.5, 36, 15].map(l)).toEqual(["π/8", "π/5", "π/12"]);
    expect([10, 1, 5].map(l)).toEqual(["0.175", "0.0175", "0.0873"]);
    expect(angleLabel(45)).toBe("45°");
  });
});

describe("the radian unit and the file version", () => {
  const view = (polar: unknown) => ({ plotWindows: [{ view: { seriesStyles: {}, yFmt: {}, polar } }] });
  it("a radian angle column needs the v11 rung; the label unit alone and the other options do not", () => {
    expect(featuresV046Rc3WouldDrop(view({ unit: "rad", step: 30 }))).toEqual(["PolarOptions.unit=rad"]);
    expect(featuresV046Rc3WouldDrop(view({ labelUnit: "rad", zero: 90, clockwise: true }))).toEqual([]);
    expect(featuresV046Rc3WouldDrop(view({ unit: "deg" }))).toEqual([]);
  });
});
