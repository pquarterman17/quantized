import { describe, expect, it } from "vitest";

import { intensityUnit } from "./intensityUnit";

describe("intensityUnit", () => {
  it.each([
    ["cps", 1], ["CPS", 1], ["counts/s", 1], ["counts/sec", 1], ["cts/sec", 1], ["Counts / second", 1], ["counts per second", 1], ["c/s", 1],
    ["s^-1", 1], ["s⁻¹", 1], ["s-1", 1], ["counts s^-1", 1], ["counts·s⁻¹", 1], ["1/s", 1], ["/s", 1], ["Hz", 1], ["(cps)", 1], ["count rate", 1],
    ["kcps", 1e3], ["Mcps", 1e6], ["mcps", 1e6], ["kHz", 1e3], ["kcounts/s", 1e3], ["10^3 counts/s", 1e3], ["10³ cps", 1e3], ["1e4 cps", 1e4], ["x1000 cts/s", 1e3],
    ["Imp/s", 1], ["imp./s", 1], ["Impulse/s", 1], ["cnt./s", 1], ["cts./sec", 1], ["Kcounts/s", 1e3], ["Kcps", 1e3],
    ["cpm", 1 / 60], ["counts/min", 1 / 60], ["counts per minute", 1 / 60], ["counts/h", 1 / 3600],
  ])("%s is a rate of %s counts per second", (unit, factor) => {
    const u = intensityUnit(unit);
    expect(u.kind).toBe("rate");
    expect(u.factor).toBeCloseTo(factor, 12);
  });
  it.each([["counts", 1], ["cts", 1], ["Counts", 1], ["photons", 1], ["kcounts", 1e3], ["10^3 counts", 1e3], ["Imp.", 1], ["cnts.", 1]])("%s is counts", (unit, factor) => {
    expect(intensityUnit(unit)).toEqual({ kind: "counts", factor });
  });
  it.each(["counts/s/mA", "cps/mA", "counts per second per monitor", "counts s^-1 mA^-1", "kcps/mA", "Imp/s/cm^2"])("%s is a rate that something else divides too: it has no counts per second", (unit) => {
    expect(intensityUnit(unit)).toEqual({ kind: "ratePer", factor: 1 });
  });
  it.each([["", "blank"], ["  ", "blank"], ["%", "percent"], ["R", "relative"], ["1", "relative"], ["normalised", "relative"], ["norm.", "relative"]])("%j is %s", (unit, kind) => {
    expect(intensityUnit(unit).kind).toBe(kind);
  });
  it.each(["arb. units", "a.u.", "emu", "V", "nm", "K/min", "Oe/s", "m/s", "m/s/s", "emu/s/g", "K/s", "days", "Ohms", "mm"])("%s is neither counts nor a rate, and is not guessed", (unit) => {
    expect(intensityUnit(unit)).toEqual({ kind: "other", factor: 1 });
  });
});
