import { beforeEach, describe, expect, it } from "vitest";

import { fromLegacy } from "../components/workshops/reflworkspace/reflWsFromLegacy";
import { TEST_PRESETS } from "../components/workshops/reflectivity/reflFit.testkit";
import { useReflWorkspace } from "./reflWorkspace";

const s = () => useReflWorkspace.getState();
const fresh = () =>
  fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
      { preset: "Silicon Oxide", thickness: 30, roughness: 4, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "xray",
  });

beforeEach(() => {
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  s().setModel(fresh());
});

describe("store snapshot identity", () => {
  it("an edit replaces only the path it touches", () => {
    const before = s().model!;
    s().updateLayerParam(before.layers[1].id, "thickness", { value: 210 });
    const after = s().model!;
    expect(after).not.toBe(before);
    expect(after.layers[0]).toBe(before.layers[0]);
    expect(after.layers[2]).toBe(before.layers[2]);
    expect(after.layers[1].sld).toBe(before.layers[1].sld);
    expect(after.globals).toBe(before.globals);
    expect(after.constraints).toBe(before.constraints);
    expect(after.samples).toBe(before.samples);
  });

  it("every no-op keeps the model reference", () => {
    const m = s().model!;
    const id = m.layers[1].id;
    s().updateLayerParam(id, "thickness", {});
    s().updateLayerParam("nope", "thickness", { value: 1 });
    s().moveLayer(id, 1);
    s().removeLayer(m.layers[0].id);
    s().removeSample("S1");
    s().removeSample("S5");
    s().removeConstraint("none");
    s().clearOverride(id, "sld", "S2");
    s().renameLayer(id, m.layers[1].name);
    s().setGlobal("scale", {});
    s().setRadiation("xray");
    s().setData(m.data);
    expect(s().model).toBe(m);
  });

  it("selectors read stored references: repeated reads agree, and a selection change keeps the model", () => {
    const a = s().model!.layers;
    expect(s().model!.layers).toBe(a);
    const m = s().model;
    s().selectLayer(s().model!.layers[1].id);
    s().selectSample("S1");
    expect(s().model).toBe(m);
    expect(s().model!.layers).toBe(a);
  });

  it("adding a sample, a constraint and a global edit keep unrelated parts shared", () => {
    const before = s().model!;
    s().addSample();
    // A new data set starts with its own magnetic SLD in every film layer (it differs from field to field): the film rows change,
    // the ambient and the substrate stay the very same objects.
    const after = s().model!.layers;
    expect(after[0]).toBe(before.layers[0]);
    expect(after[after.length - 1]).toBe(before.layers[before.layers.length - 1]);
    expect(after[1].perSample.S2?.msld).toBeDefined();
    expect(s().selectedSample).toBe("S2");
    s().setConstraint({ id: "c", target: "L1.thickness", expr: "100" });
    expect(s().model!.samples).not.toBe(before.samples);
    s().setGlobal("scale", { value: 0.9 });
    expect(s().model!.globals.background).toBe(before.globals.background);
  });

  it("setModel resets the selection", () => {
    s().selectLayer(s().model!.layers[1].id);
    s().setModel(fresh());
    expect(s().selectedLayerId).toBeNull();
  });
});
