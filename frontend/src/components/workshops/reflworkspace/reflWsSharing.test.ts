import { describe, expect, it } from "vitest";

import type { ChannelBinding } from "../reflectivity/reflFitData";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { compile } from "./reflWsCompile";
import { fromLegacy } from "./reflWsFromLegacy";
import {
  applySharing,
  cellOf,
  dataSets,
  healSharing,
  isGroupTie,
  readSharing,
  setSharedFree,
  setSharedLimits,
  setSharedValue,
  valueOf,
  withSeparateMsld,
  type Choice,
} from "./reflWsSharing";
import type { SampleId, WsModel } from "./reflWsTypes";

const B = (spin: ChannelBinding["spin"]): ChannelBinding => ({ datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin });

/** One film (Nickel) at four fields: four data sets of two cross sections. */
function film(): WsModel {
  const base = fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "neutron",
  });
  const ids: SampleId[] = ["S1", "S2", "S3", "S4"];
  return {
    ...base,
    samples: ids.map((id, k) => ({ id, label: `Field ${k + 1}` })),
    data: ids.flatMap((id) => [{ sample: id, channel: B("+") }, { sample: id, channel: B("-") }]),
  };
}

const NI = "layer-1";
const must = (m: WsModel | { refused: string }): WsModel => {
  if ("refused" in m) throw new Error(m.refused);
  return m;
};
const choose = (m: WsModel, field: "msld" | "thickness", c: Choice): WsModel => must(applySharing(m, NI, field, c));
const free = (m: WsModel): string[] => compile(m).params.filter((p) => p.vary && !p.tie && !p.expr && /L\d/.test(p.name)).map((p) => p.name).sort();
const tie = (m: WsModel, name: string): string | null => compile(m).params.find((p) => p.name === name)?.tie ?? null;

describe("reading", () => {
  it("a fresh model: every value shared and fixed", () => {
    const m = film();
    expect(dataSets(m)).toEqual(["S1", "S2", "S3", "S4"]);
    expect(readSharing(m, NI, "thickness")).toMatchObject({ state: "fixed", structure: "shared" });
  });
  it("a data set nothing is fitted against is not a data set", () => {
    const m = { ...film(), data: film().data.filter((d) => d.sample !== "S3") };
    expect(dataSets(m)).toEqual(["S1", "S2", "S4"]);
  });
});

describe("the four states, against what the fit request says", () => {
  it("one value for all: one free parameter, no cells of its own", () => {
    const m = choose(film(), "thickness", { state: "shared" });
    expect(readSharing(m, NI, "thickness")).toMatchObject({ state: "shared" });
    expect(free(m)).toEqual(["L1.thickness"]);
    expect(compile(m).params.some((p) => p.name.startsWith("S2.L1.thickness"))).toBe(false);
  });
  it("separate: four free parameters", () => {
    const m = choose(film(), "msld", { state: "separate" });
    expect(readSharing(m, NI, "msld")).toMatchObject({ state: "separate", letters: { S1: "A", S2: "B", S3: "C", S4: "D" } });
    expect(free(m)).toEqual(["L1.msld", "S2.L1.msld", "S3.L1.msld", "S4.L1.msld"]);
  });
  it("groups A A B B: two free parameters and the follower ties", () => {
    const m = choose(film(), "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    expect(readSharing(m, NI, "msld")).toMatchObject({ state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    expect(free(m)).toEqual(["L1.msld", "S3.L1.msld"]);
    expect(tie(m, "S2.L1.msld")).toBe("L1.msld");
    expect(tie(m, "S4.L1.msld")).toBe("S3.L1.msld");
    expect(m.constraints.filter(isGroupTie)).toHaveLength(2);
  });
  it("groups with the first data set in the second group", () => {
    const m = choose(film(), "msld", { state: "groups", letters: { S1: "B", S2: "A", S3: "B", S4: "A" } });
    expect(readSharing(m, NI, "msld")?.letters).toEqual({ S1: "A", S2: "B", S3: "A", S4: "B" });
    expect(free(m)).toEqual(["L1.msld", "S2.L1.msld"]);
    expect(tie(m, "S3.L1.msld")).toBe("L1.msld");
    expect(tie(m, "S4.L1.msld")).toBe("S2.L1.msld");
  });
  it("fixed: nothing free, structure kept", () => {
    const g = choose(film(), "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    const m = choose(g, "msld", { state: "fixed" });
    expect(readSharing(m, NI, "msld")).toMatchObject({ state: "fixed", structure: "groups" });
    expect(free(m)).toEqual([]);
  });
  it("a state read back is the state written, for every state", () => {
    for (const c of [{ state: "shared" }, { state: "separate" }, { state: "groups", letters: { S1: "A", S2: "B", S3: "A", S4: "B" } }] as Choice[]) {
      const m = choose(film(), "thickness", c);
      expect(readSharing(m, NI, "thickness")?.state).toBe(c.state);
    }
  });
});

describe("numbers typed are never lost", () => {
  it("separate, typed, shared, separate again: each data set finds its value", () => {
    let m = choose(film(), "msld", { state: "separate" });
    for (const [s, v] of [["S1", 1e-6], ["S2", 2e-6], ["S3", 3e-6], ["S4", 4e-6]] as [SampleId, number][]) m = setSharedValue(m, NI, "msld", s, { value: v });
    m = choose(m, "msld", { state: "shared" });
    expect(valueOf(m, NI, "msld", "S3")?.value).toBe(1e-6);
    m = choose(m, "msld", { state: "separate" });
    expect([1, 2, 3, 4].map((k) => valueOf(m, NI, "msld", `S${k}` as SampleId)?.value)).toEqual([1e-6, 2e-6, 3e-6, 4e-6]);
  });
  it("through groups and back", () => {
    let m = choose(film(), "msld", { state: "separate" });
    m = setSharedValue(m, NI, "msld", "S2", { value: 2e-6 });
    m = setSharedValue(m, NI, "msld", "S4", { value: 4e-6 });
    m = choose(m, "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    expect(valueOf(m, NI, "msld", "S2")?.value).toBe(m.layers[1].msld.value);
    m = choose(m, "msld", { state: "separate" });
    expect(valueOf(m, NI, "msld", "S2")?.value).toBe(2e-6);
    expect(valueOf(m, NI, "msld", "S4")?.value).toBe(4e-6);
  });
  it("typing into a group moves every member; the mirror follows", () => {
    let m = choose(film(), "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    m = setSharedValue(m, NI, "msld", "S2", { value: 7e-7 });
    expect(valueOf(m, NI, "msld", "S1")?.value).toBe(7e-7);
    expect(m.layers[1].perSample.S2?.msld?.value).toBe(7e-7);
    expect(compile(m).params.find((p) => p.name === "L1.msld")?.value).toBe(7e-7);
  });
});

describe("limits, fitting, the cell a fit reports", () => {
  it("limits go to every group's value", () => {
    let m = choose(film(), "msld", { state: "separate" });
    m = setSharedLimits(m, NI, "msld", { min: 0, max: 5e-6 });
    const p = compile(m).params.filter((x) => x.name.endsWith("L1.msld"));
    expect(p.map((x) => [x.min, x.max])).toEqual(Array(4).fill([0, 5e-6]));
  });
  it("fitting on and off", () => {
    let m = choose(film(), "msld", { state: "separate" });
    m = setSharedFree(m, NI, "msld", false);
    expect(free(m)).toEqual([]);
    m = setSharedFree(m, NI, "msld", true);
    expect(free(m)).toHaveLength(4);
  });
  it("the cell a data set's value is fitted in", () => {
    const m = choose(film(), "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    expect([1, 2, 3, 4].map((k) => cellOf(m, NI, "msld", `S${k}` as SampleId))).toEqual(["L1.msld", "L1.msld", "S3.L1.msld", "S3.L1.msld"]);
  });
});

describe("constraints", () => {
  it("one the user wrote locks the value and nothing changes", () => {
    const m = { ...film(), constraints: [{ id: "constraint-1", target: "S2.L1.msld", expr: "0.5*L1.msld" }] };
    const r = applySharing(m, NI, "msld", { state: "separate" });
    expect("refused" in r && r.refused).toMatch(/constraint you wrote/);
    expect(readSharing(m, NI, "msld")?.locked).not.toBeNull();
    expect(readSharing(m, NI, "thickness")?.locked).toBeNull();
  });
  it("the user's constraints stay when another value changes", () => {
    const m = { ...film(), constraints: [{ id: "constraint-1", target: "S2.L1.msld", expr: "0.5*L1.msld" }] };
    const out = choose(m, "thickness", { state: "shared" });
    expect(out.constraints).toContainEqual(m.constraints[0]);
  });
  it("a layer moved takes its ties with it", async () => {
    const { reorderLayer } = await import("../../../lib/reflWsLayerOps");
    const base = fromLegacy({
      layers: [
        { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
        { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
        { preset: "Gold", thickness: 50, roughness: 5, sld: 0 },
        { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
      ],
      presets: TEST_PRESETS,
      radiation: "neutron",
    });
    const f = film();
    const m = choose({ ...f, layers: base.layers }, "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    const moved = reorderLayer(m, NI, 2);
    expect(readSharing(moved, NI, "msld")?.state).toBe("groups");
    expect(tie(moved, "S2.L2.msld")).toBe("L2.msld");
  });
  it("ties to a data set that is gone are dropped", () => {
    const m = choose(film(), "msld", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } });
    const gone = healSharing({ ...m, samples: m.samples.filter((s) => s.id !== "S4"), data: m.data.filter((d) => d.sample !== "S4") });
    expect(gone.constraints.filter(isGroupTie)).toHaveLength(1);
  });
  it("a new data set starts with a magnetic SLD of its own", () => {
    const m = withSeparateMsld(film(), "S3");
    expect(m.layers[1].perSample.S3?.msld).toBeDefined();
    expect(m.layers[0].perSample.S3).toBeUndefined();
  });
});
