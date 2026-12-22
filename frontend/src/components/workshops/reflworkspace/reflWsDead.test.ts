// Magnetic dead layers: a cell nobody touched sends no field; one that has a value sends it, for the polarised film layers only,
// per data set when the menu says so; the strip shows them; giving one up sends nothing again.

import { describe, expect, it } from "vitest";

import { appendSample } from "../../../lib/reflWsLayerOps";
import { startDomain } from "../../../lib/reflWsDomain";
import type { WsModel } from "../../../lib/reflWsModel";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { compile } from "./reflWsCompile";
import { fromLegacy } from "./reflWsFromLegacy";
import { stripOf } from "./reflWsStrip";
import { applySharing, setSharedLimits, setSharedValue, undeclareDead } from "./reflWsSharing";

const spin = (s: "+" | "-" | "none") => ({ datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: s });

function film(polarised = true): WsModel {
  const m = fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "neutron",
  });
  return { ...m, data: polarised ? [{ sample: "S1", channel: spin("+") }, { sample: "S1", channel: spin("-") }] : [{ sample: "S1", channel: spin("none") }] };
}
const NI = "layer-1";
const names = (m: WsModel): string[] => compile(m).params.map((p) => p.name);

describe("a dead layer is sent only once it has a value", () => {
  it("an untouched model sends no dead field, and a declared 0 is sent as a declared 0", () => {
    expect(names(film()).some((n) => /dead/.test(n))).toBe(false);
    const m = setSharedValue(film(), NI, "dead_above", "S1", { value: 0 });
    const row = compile(m).params.find((p) => p.name === "L1.dead_above");
    expect(row).toMatchObject({ value: 0, vary: false, min: 0 });
    expect(names(m).some((n) => n === "L1.dead_below")).toBe(false);
  });

  it("is for magnetic layers: nothing for unpolarised data, the ambient or the substrate", () => {
    const m = setSharedValue(film(false), NI, "dead_above", "S1", { value: 10 });
    expect(names(m).some((n) => /dead/.test(n))).toBe(false);
    let p = film();
    p = { ...p, layers: p.layers.map((l, i) => (i === 2 ? { ...l, dead_below: { value: 5, vary: false, min: null, max: null } } : l)) };
    expect(names(p).some((n) => /dead/.test(n))).toBe(false);
  });

  it("fitted, with limits: the menu writes both and the request carries them", () => {
    let m = setSharedValue(film(), NI, "dead_below", "S1", { value: 8 });
    const r = applySharing(m, NI, "dead_below", { state: "shared" });
    m = "refused" in r ? m : r;
    m = setSharedLimits(m, NI, "dead_below", { min: 2, max: 30 });
    expect(compile(m).params.find((p) => p.name === "L1.dead_below")).toMatchObject({ value: 8, vary: true, min: 2, max: 30 });
  });

  it("separate for each data set: a row of its own for each", () => {
    let m = film();
    m = (appendSample(m) as { model: WsModel }).model;
    m = { ...m, data: [...m.data, { sample: "S2", channel: spin("+") }] };
    m = setSharedValue(m, NI, "dead_above", "S1", { value: 8 });
    const r = applySharing(m, NI, "dead_above", { state: "separate" });
    expect("refused" in r).toBe(false);
    expect(names(r as WsModel)).toEqual(expect.arrayContaining(["L1.dead_above", "S2.L1.dead_above"]));
  });

  it("giving one up sends nothing again, for every data set", () => {
    let m = setSharedValue(film(), NI, "dead_above", "S1", { value: 8 });
    m = undeclareDead(m, NI, "dead_above");
    expect(names(m).some((n) => /dead/.test(n))).toBe(false);
    expect(m.layers[1].dead_above).toBeUndefined();
  });

  it("a magnetic domain copy declares and ties the same dead layers", () => {
    const m = startDomain(setSharedValue(film(), NI, "dead_below", "S1", { value: 6 }));
    const c = compile(m);
    expect(c.params.find((p) => p.name === "B.L1.dead_below")?.tie).toBe("L1.dead_below");
  });
});

describe("the strip shows them", () => {
  it("a film's dead layers, at its two ends, in Å", () => {
    let m = setSharedValue(film(), NI, "dead_above", "S1", { value: 12 });
    m = setSharedValue(m, NI, "dead_below", "S1", { value: 7 });
    const strip = stripOf(m.layers, m.repeats, "S1");
    expect(strip.layers.find((l) => l.kind === "film")?.dead).toEqual({ above: 12, below: 7 });
    expect(stripOf(film().layers, undefined, "S1").layers.find((l) => l.kind === "film")?.dead).toBeUndefined();
  });
});
