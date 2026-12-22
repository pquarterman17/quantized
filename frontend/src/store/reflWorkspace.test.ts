import { beforeEach, describe, expect, it } from "vitest";
import type { LayerField, WsLayer, WsModel, WsParam } from "../lib/reflWsModel";
import { useReflWorkspace } from "./reflWorkspace";

const p = (value: number, vary = false): WsParam => ({ value, vary, min: null, max: null });
const layer = (id: string, thickness: number): WsLayer => ({
  id,
  name: id,
  preset: "",
  thickness: p(thickness),
  sld: p(4e-6),
  isld: p(0),
  roughness: p(5),
  msld: p(0),
  mangle: p(0),
  perSample: {},
});
const model = (): WsModel => ({
  engine: "collinear",
  radiation: "neutron",
  layers: [layer("amb", 0), layer("a", 100), layer("b", 200), layer("sub", 0)],
  samples: [{ id: "S1", label: "Sample 1" }],
  data: [],
  constraints: [],
  globals: { scale: p(1), background: p(0) },
});
const s = () => useReflWorkspace.getState();
const ids = () => s().model?.layers.map((l) => l.id);

beforeEach(() => {
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  s().setModel(model());
});

describe("reflWorkspace store", () => {
  it("reordering keeps each layer's own settings", () => {
    s().updateLayerParam("a", "thickness", { vary: true, min: 50, max: 150 });
    s().updateLayerParam("a", "sld", { value: 1e-6 }, "S2");
    s().moveLayer("a", 2);
    expect(ids()).toEqual(["amb", "b", "a", "sub"]);
    const a = s().model!.layers[2];
    expect(a.thickness).toEqual({ value: 100, vary: true, min: 50, max: 150 });
    expect(a.perSample.S2?.sld?.value).toBe(1e-6);
  });

  it("keeps the ambient first and the substrate last", () => {
    s().moveLayer("amb", 2);
    s().moveLayer("sub", 1);
    s().moveLayer("a", 99);
    expect(ids()).toEqual(["amb", "b", "a", "sub"]);
    s().moveLayer("b", -5);
    expect(ids()).toEqual(["amb", "b", "a", "sub"]);
    s().removeLayer("amb");
    s().removeLayer("sub");
    expect(ids()).toEqual(["amb", "b", "a", "sub"]);
    s().addLayer("sub");
    expect(ids()!.at(-1)).toBe("sub");
    expect(ids()).toHaveLength(5);
  });

  it("no-op actions keep every reference", () => {
    const before = s();
    s().updateLayerParam("a", "thickness", { value: 100 });
    s().updateLayerParam("missing", "thickness", { value: 1 });
    s().moveLayer("a", 1);
    s().moveLayer("missing", 2);
    s().removeLayer("missing");
    s().removeSample("S1");
    s().removeSample("S5");
    s().removeConstraint("nope");
    s().selectLayer(null);
    s().selectSample("S1");
    s().setModel(before.model);
    expect(s().model).toBe(before.model);
    expect(s().selectedLayerId).toBe(before.selectedLayerId);
  });

  it("a change replaces only the touched path", () => {
    const before = s().model!;
    s().updateLayerParam("b", "roughness", { value: 9 });
    const after = s().model!;
    expect(after).not.toBe(before);
    expect(after.layers[1]).toBe(before.layers[1]);
    expect(after.layers[2]).not.toBe(before.layers[2]);
    expect(after.samples).toBe(before.samples);
    expect(after.globals).toBe(before.globals);
  });

  it("a sample override starts from the primary value and is created once", () => {
    s().updateLayerParam("a", "thickness", { value: 120 }, "S2" as const);
    const o = s().model!.layers[1].perSample.S2?.thickness;
    expect(o).toEqual({ value: 120, vary: false, min: null, max: null });
    expect(s().model!.layers[1].thickness.value).toBe(100);
    const ref = s().model;
    s().updateLayerParam("a", "thickness", { value: 120 }, "S2");
    expect(s().model).toBe(ref);
  });

  it("adds and removes layers, selecting the new one", () => {
    s().addLayer("a");
    expect(ids()).toEqual(["amb", "a", "layer-4", "b", "sub"]);
    expect(s().selectedLayerId).toBe("layer-4");
    s().removeLayer("layer-4");
    expect(ids()).toEqual(["amb", "a", "b", "sub"]);
    expect(s().selectedLayerId).toBeNull();
  });

  it("adds samples up to eight and removing one clears its overrides", () => {
    for (let i = 0; i < 9; i++) s().addSample();
    expect(s().model!.samples.map((x) => x.id)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]);
    s().updateLayerParam("a", "sld" as LayerField, { value: 2e-6 }, "S3");
    s().setConstraint({ id: "c1", target: "S3.L1.thickness", expr: "L1.thickness" });
    s().selectSample("S3");
    s().removeSample("S3");
    expect(s().model!.samples.map((x) => x.id)).not.toContain("S3");
    expect(s().model!.layers[1].perSample.S3).toBeUndefined();
    expect(s().model!.constraints).toEqual([]);
    expect(s().selectedSample).toBe("S1");
  });

  it("sets, replaces and removes constraints", () => {
    s().setConstraint({ id: "c1", target: "L2.thickness", expr: "100 - L1.thickness" });
    s().setConstraint({ id: "c1", target: "L2.thickness", expr: "200 - L1.thickness" });
    expect(s().model!.constraints).toHaveLength(1);
    expect(s().model!.constraints[0].expr).toBe("200 - L1.thickness");
    s().removeConstraint("c1");
    expect(s().model!.constraints).toEqual([]);
  });
});
