// The limits a fit really uses, in one place; and the limit a fit stopped at is named.

import { describe, expect, it } from "vitest";

import { compile } from "./reflWsCompile";
import { fitCells } from "./reflWsCells";
import { fromLegacy } from "./reflWsFromLegacy";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { checkLimits, defaultLimits, effectiveLimits, outside, widenedLimit } from "./reflWsLimits";
import type { WsParam } from "./reflWsTypes";

const p = (value: number, min: number | null = null, max: number | null = null, vary = true): WsParam => ({ value, vary, min, max });

describe("the limits when none is typed", () => {
  it("per field, around the value as it stands", () => {
    expect(defaultLimits("thickness", 200)).toEqual([100, 300]);
    expect(defaultLimits("thickness", 0)).toEqual([0, 100]);
    expect(defaultLimits("roughness", 2)).toEqual([0, 15]);
    expect(defaultLimits("roughness", 10)).toEqual([0, 30]);
    expect(defaultLimits("sld", 4e-6)).toEqual([2e-6, 6e-6]);
    expect(defaultLimits("msld", 0)).toEqual([-1e-6, 1e-6]);
    expect(defaultLimits("isld", 1e-7)[0]).toBeGreaterThanOrEqual(0);
    expect(defaultLimits("mangle", 30)).toEqual([0, 180]);
    expect(defaultLimits("dead_above", 20)).toEqual([0, 100]);
    expect(defaultLimits("dead_below", 80)).toEqual([0, 160]);
  });
  it("follow the value when it changes", () => {
    expect(defaultLimits("thickness", 300)).toEqual([150, 450]);
  });
  it("a typed limit replaces its own side only", () => {
    expect(effectiveLimits("thickness", p(200, 150, null))).toEqual({ lo: 150, hi: 300, typedLo: true, typedHi: false });
    expect(effectiveLimits("thickness", p(200, null, 250))).toEqual({ lo: 100, hi: 250, typedLo: false, typedHi: true });
  });
  it("the request carries exactly what the screen shows", () => {
    const m = fromLegacy({ layers: [{ preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 }, { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 }, { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 }], presets: TEST_PRESETS, radiation: "xray" });
    const sent = compile(m).params.find((q) => q.name === "L1.thickness");
    const shown = effectiveLimits("thickness", m.layers[1].thickness);
    expect([sent?.min, sent?.max]).toEqual([shown.lo, shown.hi]);
  });
});

describe("checking a limit", () => {
  it("refuses a lower limit that is not below the upper one", () => {
    expect(checkLimits(1, 2)).toBeNull();
    expect(checkLimits(2, 2)).toMatch(/lower limit must be below/);
    expect(checkLimits(3, 2)).toMatch(/lower limit must be below/);
  });
  it("a value outside its limits is said to be", () => {
    const l = effectiveLimits("thickness", p(200, 250, null));
    expect(outside(l, 200)).toBe(true);
    expect(outside(effectiveLimits("thickness", p(200)), 200)).toBe(false);
  });
  it("widening moves one side by half the range, never a thickness below zero", () => {
    const l = effectiveLimits("thickness", p(300, null, null)); // [150, 450]
    expect(widenedLimit("thickness", l, "hi")).toBe(600);
    expect(widenedLimit("thickness", { lo: 10, hi: 30, typedLo: false, typedHi: false }, "lo")).toBe(0);
    expect(widenedLimit("sld", { lo: 2e-6, hi: 6e-6, typedLo: false, typedHi: false }, "lo")).toBeCloseTo(0, 12);
  });
});

describe("the limit a fit stopped at is named", () => {
  const params = [{ name: "L1.thickness", value: 300, stderr: null, vary: true, tie: null, at_bound: true }] as never;
  it("from the request it ran with, defaults included", () => {
    const cells = fitCells(params, "scaled", [{ name: "L1.thickness", min: 100, max: 300 }]);
    expect(cells.get("L1.thickness")).toMatchObject({ atLimit: true, limit: 300 });
    expect(fitCells(params, "scaled", []).get("L1.thickness")?.limit).toBeUndefined();
  });
});
