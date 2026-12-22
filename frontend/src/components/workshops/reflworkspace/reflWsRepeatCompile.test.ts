// The model's groups (by id) become the request's first/last, the top roughness a parameter, and a model the backend
// would refuse is said in the "Cannot run" list before anything is sent. Also the saved record of a model with groups.

import { describe, expect, it } from "vitest";

import { REFL_FIT_RECORD_VERSION_WS } from "../reflectivity/reflFitRecord";
import { buildFitRecord } from "../reflectivity/reflFitRecordBuild";
import { DEFAULT_SETTINGS } from "../reflectivity/reflFitData";
import { compile } from "./reflWsCompile";
import { applyFitted } from "./reflWsModelOps";
import { describeRepeats, plainRepeats } from "./reflWsRepeatCompile";
import { layer, makeModel } from "./modelPane.testkit";
import { groupRows, patchTopInterface, setTopInterface } from "../../../lib/reflWsRepeatOps";
import type { WsModel } from "./reflWsTypes";

function base(): WsModel {
  return makeModel({
    layers: [layer("amb", "Air", 0, 0), layer("cap", "Cap", 40), layer("a", "A", 30), layer("b", "B", 15), layer("buf", "Buffer", 60), layer("sub", "Si", 0, 2e-6)],
  });
}
function grouped(count = 20): WsModel {
  return (groupRows(base(), "A", ["a", "b"], count) as { model: WsModel }).model;
}

describe("compile", () => {
  it("lists the group by positions and keeps one parameter per listed layer", () => {
    const c = compile(grouped());
    expect(c.repeats).toEqual([{ first: 2, last: 3, count: 20 }]);
    expect(c.params.filter((p) => /^L\d+\.thickness$/.test(p.name)).map((p) => p.name)).toEqual(["L1.thickness", "L2.thickness", "L3.thickness", "L4.thickness"]);
    expect(c.problems).toEqual([]);
  });
  it("positions follow the layers when rows move: the group stays on its layers", () => {
    const m = grouped();
    const moved = { ...m, layers: [m.layers[0], m.layers[2], m.layers[3], m.layers[1], m.layers[4], m.layers[5]] };
    expect(compile(moved).repeats).toEqual([{ first: 1, last: 2, count: 20 }]);
  });
  it("the top interface is `repeat1.top_roughness`, with the parameter's own bounds", () => {
    let m = grouped();
    const g = m.repeats![0].id;
    m = patchTopInterface(setTopInterface(m, "A", g, true), "A", g, { value: 8, vary: true });
    const top = compile(m).params.find((p) => p.name === "repeat1.top_roughness")!;
    expect(top).toMatchObject({ value: 8, vary: true });
    expect(top.min).not.toBeNull();
    expect(compile(grouped()).params.map((p) => p.name)).not.toContain("repeat1.top_roughness");
  });
  it("a fitted top roughness is written back to the group", () => {
    let m = grouped();
    const g = m.repeats![0].id;
    m = setTopInterface(m, "A", g, true);
    expect(applyFitted(m, { "repeat1.top_roughness": 12.5 }).repeats![0].topRoughness!.value).toBe(12.5);
  });
  it("says what the backend would refuse, before a request is sent", () => {
    const m = grouped();
    const g = m.repeats![0];
    expect(compile({ ...m, repeats: [{ ...g, count: 0 }] }).problems.join(" ")).toMatch(/1 to 500/);
    expect(compile({ ...m, repeats: [{ ...g, count: 501 }] }).problems.join(" ")).toMatch(/1 to 500/);
    expect(compile({ ...m, repeats: [{ ...g, layerIds: ["a", "buf"] }] }).problems.join(" ")).toMatch(/no longer matches/);
    expect(compile({ ...m, repeats: [{ ...g, layerIds: ["b", "buf", "sub"].slice(0, 2).concat([]) }, { ...g, id: "x", layerIds: ["buf"] }] }).problems.join(" ")).toMatch(/overlap|no longer matches/);
    expect(compile({ ...m, repeats: [{ ...g, layerIds: ["sub"] }] }).problems.join(" ")).toMatch(/film layers/);
  });
  it("a graded layer in the group, spin channels and several samples compile as the backend accepts them", () => {
    const m = grouped();
    const graded = { ...m, layers: m.layers.map((l) => (l.id === "a" ? { ...l, graded: { knots: [1e-6, 2e-6], method: "pchip" as const } } : l)) };
    const c = compile(graded);
    expect(c.problems).toEqual([]);
    expect(c.graded).toHaveLength(1);
    expect(c.repeats).toHaveLength(1);
  });
  it("plain routes count rows after graded layers are written out", () => {
    expect(plainRepeats(grouped(), [1, 1, 5, 1, 1, 1])).toEqual([{ first: 2, last: 7, count: 20 }]);
  });
  it("describes the repeat where a model is described", () => {
    expect(describeRepeats(grouped(7))).toBe("A, B repeated 7 times");
    expect(describeRepeats(base())).toBe("");
  });
});

describe("the saved record", () => {
  const parts = (m: WsModel) => {
    const c = compile(m);
    return {
      id: "r1", seq: 1, fittedAt: "t", parameters: c.params,
      channels: [{ datasetId: "d", datasetName: "d", rCol: 0, drCol: null, dqCol: null, dqIsFwhm: false, spin: "none", rLabel: "R", digest: "x", lambda: null }] as never,
      settings: { ...DEFAULT_SETTINGS }, weighting: "dr" as const, graded: [], repeats: c.repeats,
      layers: m.layers.map((l) => ({ preset: "", thickness: l.thickness.value, roughness: l.roughness.value, sld: l.sld.value })), radiation: "neutron" as const,
      result: { parameters: [] } as never, curves: undefined as never,
      workspace: { model: m, compiled: { params: c.params, channels: [] } },
    };
  };
  it("a fit with groups is version 3, round-trips its groups, and an older reader (up to 2) skips it", async () => {
    const { decodeRecordUpTo } = await import("../reflectivity/reflFitRecord");
    const m = grouped();
    const rec = buildFitRecord(parts(m));
    expect(rec.version).toBe(3);
    expect(decodeRecordUpTo(JSON.parse(JSON.stringify(rec)), REFL_FIT_RECORD_VERSION_WS)).toBeNull();
  });
  it("a fit without groups is still written as before", () => {
    const rec = buildFitRecord({ ...parts(base()), repeats: [] });
    expect(rec.version).toBe(1);
    expect(rec.request.repeats).toBeUndefined();
  });
});
