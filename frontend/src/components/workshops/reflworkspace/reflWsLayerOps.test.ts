import { describe, expect, it } from "vitest";

import type { WsModel, WsParam } from "../../../lib/reflWsModel";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { compile } from "./reflWsCompile";
import { fromLegacy } from "./reflWsFromLegacy";
import {
  constraintsLostByRemoving,
  deleteLayer,
  dropSample,
  insertLayer,
  patchLayerParam,
  remapLayerRefs,
  renameLayer,
  reorderLayer,
  clearSampleOverride,
} from "./reflWsLayerOps";

const BIND = { datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" as const };
const base = (): WsModel => {
  const m = fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
      { preset: "Silicon Oxide", thickness: 30, roughness: 4, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "xray",
    channels: [BIND],
  });
  return { ...m, samples: [...m.samples, { id: "S2", label: "Sample 2" }], data: [...m.data, { channel: BIND, sample: "S2" }] };
};
const val = (value: number, vary = false): WsParam => ({ value, vary, min: null, max: null });
const idOf = (m: WsModel, name: string): string => (m.layers.find((l) => l.name === name) as { id: string }).id;

describe("reordering keeps every per-layer setting with its layer", () => {
  it("a per-sample value and a vary flag move with the row (a position-keyed store would not)", () => {
    let m = base();
    const ni = idOf(m, "Nickel");
    m = patchLayerParam(m, ni, "thickness", { value: 260, vary: true, min: 100, max: 300 }, "S2");
    m = patchLayerParam(m, ni, "roughness", { vary: true });
    const before = compile(m).params;
    expect(before.find((p) => p.name === "S2.L1.thickness")?.value).toBe(260);

    const moved = reorderLayer(m, ni, 2);
    expect(moved.layers.map((l) => l.name)).toEqual(["Air / Vacuum", "Silicon Oxide", "Nickel", "Silicon"]);
    const after = compile(moved).params;
    // The Nickel cell is now layer 2: same value, same settings, new position in the name.
    expect(after.find((p) => p.name === "S2.L2.thickness")).toMatchObject({ value: 260, vary: true, min: 100, max: 300 });
    expect(after.find((p) => p.name === "S2.L1.thickness")).toBeUndefined();
    expect(after.find((p) => p.name === "L2.roughness")).toMatchObject({ value: 5, vary: true });
    expect(after.find((p) => p.name === "L1.roughness")).toMatchObject({ value: 4, vary: false });
  });

  it("positional constraint text follows the layer; friendly names are untouched", () => {
    let m = base();
    const ni = idOf(m, "Nickel");
    m = {
      ...m,
      constraints: [
        { id: "a", target: "L2.thickness", expr: "300 - L1.thickness" },
        { id: "b", target: "L2.roughness[@S2]", expr: "Nickel.roughness" },
        { id: "c", target: "S2.L1.sld", expr: "L1.sld*2" },
      ],
    };
    const moved = reorderLayer(m, ni, 2);
    expect(moved.constraints.map((c) => [c.target, c.expr])).toEqual([
      ["L1.thickness", "300 - L2.thickness"],
      ["L1.roughness[@S2]", "Nickel.roughness"],
      ["S2.L2.sld", "L2.sld*2"],
    ]);
    // Same meaning after: the sum constraint still sets the oxide from the nickel.
    const out = compile(moved);
    expect(out.problems).toEqual([]);
    expect(out.params.find((p) => p.name === "L1.thickness")).toMatchObject({ expr: "300 - L2.thickness", value: 100 });
  });

  it("inserting and removing shift references, and removing drops what named the row", () => {
    const m = { ...base(), constraints: [{ id: "a", target: "L2.thickness", expr: "L1.thickness" }, { id: "b", target: "L3.sld", expr: "L2.sld" }] };
    const ins = insertLayer(m, idOf(m, "Air / Vacuum")) as { model: WsModel; id: string };
    expect(ins.model.constraints.map((c) => c.target)).toEqual(["L3.thickness", "L4.sld"]);
    const ni = idOf(m, "Nickel");
    expect(constraintsLostByRemoving(m, ni).map((c) => c.id)).toEqual(["a"]);
    const gone = deleteLayer(m, ni);
    expect(gone.constraints.map((c) => [c.target, c.expr])).toEqual([["L2.sld", "L1.sld"]]);
    const ox = deleteLayer(m, idOf(m, "Silicon Oxide"));
    expect(ox.constraints.map((c) => c.id)).toEqual([]);
  });

  it("the ambient and substrate cannot be moved or removed; no-ops return the same model", () => {
    const m = base();
    expect(reorderLayer(m, m.layers[0].id, 2)).toBe(m);
    expect(deleteLayer(m, m.layers[3].id)).toBe(m);
    expect(reorderLayer(m, m.layers[1].id, 1)).toBe(m);
    expect(patchLayerParam(m, m.layers[1].id, "thickness", {})).toBe(m);
    expect(clearSampleOverride(m, m.layers[1].id, "thickness", "S2")).toBe(m);
  });

  it("clearing an override makes the cell follow the primary again", () => {
    let m = base();
    const ni = idOf(m, "Nickel");
    m = patchLayerParam(m, ni, "sld", { value: 1e-5 }, "S2");
    expect(compile(m).params.some((p) => p.name === "S2.L1.sld")).toBe(true);
    m = clearSampleOverride(m, ni, "sld", "S2");
    expect(compile(m).params.some((p) => p.name === "S2.L1.sld")).toBe(false);
    expect(m.layers[1].perSample).toEqual({});
  });

  it("renaming a layer rewrites the constraints that used its name, unless the name is shared", () => {
    const m = { ...base(), constraints: [{ id: "a", target: "L2.thickness", expr: "Nickel.thickness*2" }] };
    expect(renameLayer(m, idOf(m, "Nickel"), "Cobalt").constraints[0].expr).toBe("Cobalt.thickness*2");
  });

  it("removing a sample drops its overrides, reassigns its data and drops constraints that target it, in either spelling", () => {
    let m = base();
    m = patchLayerParam(m, idOf(m, "Nickel"), "sld", { value: 1e-5 }, "S2");
    m = { ...m, constraints: [{ id: "a", target: "S2.L1.thickness", expr: "1" }, { id: "b", target: "Nickel.sld[@S2]", expr: "1" }, { id: "k", target: "L1.sld", expr: "1" }] };
    const out = dropSample(m, "S2");
    expect(out.constraints.map((c) => c.id)).toEqual(["k"]);
    expect(out.data.map((d) => d.sample)).toEqual(["S1", "S1"]);
    expect(out.layers.every((l) => Object.keys(l.perSample).length === 0)).toBe(true);
  });

  it("remapLayerRefs leaves mixture names and unparsable text alone", () => {
    expect(remapLayerRefs("B.L1.sld + L1.sld", (i) => i + 1)).toBe("B.L1.sld + L2.sld");
    expect(remapLayerRefs("1 +", (i) => i + 1)).toBe("1 +");
    expect(remapLayerRefs("L1.sld", () => null)).toBeNull();
    void val;
  });
});
