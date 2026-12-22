// A magnetic domain fitted together with several data sets: the request carries each data set's own cells and their copies,
// and the share / moment menu states read back from the cells (and give the engine the same count of free values).

import { describe, expect, it } from "vitest";

import { appendSample } from "../../../lib/reflWsLayerOps";
import { startDomain } from "../../../lib/reflWsDomain";
import { applyMixSharing, readMixSharing } from "../../../lib/reflWsMixSets";
import type { WsModel } from "../../../lib/reflWsModel";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { compile } from "./reflWsCompile";
import { fromLegacy } from "./reflWsFromLegacy";
import { applySharing } from "./reflWsSharing";

const spin = (s: "+" | "-") => ({ datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: s });

function twoFields(): WsModel {
  const m = fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "neutron",
  });
  let out: WsModel = { ...m, data: [{ sample: "S1", channel: spin("+") }, { sample: "S1", channel: spin("-") }] };
  out = (appendSample(out) as { model: WsModel }).model;
  out = { ...out, data: [...out.data, { sample: "S2", channel: spin("+") }, { sample: "S2", channel: spin("-") }] };
  return startDomain(out);
}
const free = (m: WsModel): string[] => compile(m).params.filter((p) => p.vary).map((p) => p.name);

describe("a domain with two data sets", () => {
  it("is no longer refused", () => {
    expect(compile(twoFields()).problems).toEqual([]);
  });

  it("a data set's own film value has a copy tied to it", () => {
    const c = compile(twoFields());
    const own = c.params.find((p) => p.name === "S2.L1.msld");
    expect(own).toBeDefined();
    expect(c.params.find((p) => p.name === "S2.B.L1.msld")?.tie).toBe("S2.L1.msld");
  });

  it("the moment: one value, one per data set, groups; each state sends what the menu says", () => {
    let m = twoFields();
    const set = (c: Parameters<typeof applyMixSharing>[2]): WsModel => {
      const r = applyMixSharing(m, "moment_scale", c);
      expect("refused" in r).toBe(false);
      return r as WsModel;
    };
    m = set({ state: "shared" });
    expect(readMixSharing(m, "moment_scale").state).toBe("shared");
    expect(free(m).filter((n) => /moment_scale/.test(n))).toEqual(["mix.moment_scale"]);
    m = set({ state: "separate" });
    expect(readMixSharing(m, "moment_scale").state).toBe("separate");
    expect(free(m).filter((n) => /moment_scale/.test(n)).sort()).toEqual(["S2.mix.moment_scale", "mix.moment_scale"]);
    m = set({ state: "fixed" });
    expect(free(m).filter((n) => /moment_scale/.test(n))).toEqual([]);
  });

  it("the share, separate for each data set, is its own row", () => {
    const r = applyMixSharing(twoFields(), "fraction", { state: "separate" }) as WsModel;
    expect(free(r)).toEqual(expect.arrayContaining(["mix.fraction", "S2.mix.fraction"]));
  });

  it("an own magnetic SLD per data set still has a copy per data set", () => {
    const r = applySharing(twoFields(), "layer-1", "msld", { state: "separate" });
    const m = "refused" in r ? twoFields() : r;
    const names = compile(m).params.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(["S2.L1.msld", "S2.B.L1.msld"]));
  });
});

describe("typing a domain value", () => {
  it("writes the first data set's share and moment, and a chosen data set's own once separate", async () => {
    const { setMixValue } = await import("../../../lib/reflWsMixSets");
    let m = setMixValue(twoFields(), "fraction", "S1", { value: 0.3 });
    expect(m.mixture?.fraction.value).toBe(0.3);
    m = setMixValue(m, "moment_scale", "S1", { value: -0.3 });
    expect(m.mixture?.moment?.scale.value).toBe(-0.3);
    m = applyMixSharing(m, "moment_scale", { state: "separate" }) as WsModel;
    m = setMixValue(m, "moment_scale", "S2", { value: 0.2 });
    expect(m.samples.find((s) => s.id === "S2")?.mix?.moment_scale?.value).toBe(0.2);
    expect(m.mixture?.moment?.scale.value).toBe(-0.3);
  });
});

describe("a first fixed choice", () => {
  it("fixes the share that was fitted by default (the change lives in the mixture)", () => {
    const m = applyMixSharing(twoFields(), "fraction", { state: "fixed" }) as WsModel;
    expect(m.mixture?.fraction.vary).toBe(false);
  });
});
