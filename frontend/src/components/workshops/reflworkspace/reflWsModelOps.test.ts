import { describe, expect, it } from "vitest";

import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { applyFitted, materialOf, starterModel, toModelLayers, withMaterial, withRadiation } from "./reflWsModelOps";

describe("reflWsModelOps", () => {
  it("builds the Air / Nickel / Silicon starter with each material's SLD", () => {
    const m = starterModel(TEST_PRESETS, "xray");
    expect(m.layers.map((l) => l.name)).toEqual(["Air / Vacuum", "Nickel", "Silicon"]);
    expect(m.layers[1].sld.value).toBe(7.18e-5);
    expect(m.layers.map((l) => materialOf(l, TEST_PRESETS, "xray"))).toEqual(["Air / Vacuum", "Nickel", "Silicon"]);
  });

  it("moves a material layer to the other radiation and leaves a custom one alone", () => {
    const m0 = starterModel(TEST_PRESETS, "xray");
    const custom = { ...m0, layers: m0.layers.map((l, i) => (i === 2 ? { ...l, sld: { ...l.sld, value: 1e-5 } } : l)) };
    const n = withRadiation(custom, "neutron", TEST_PRESETS);
    expect(n.radiation).toBe("neutron");
    expect(n.layers[1].sld.value).toBe(9.4e-6);
    expect(n.layers[2].sld.value).toBe(1e-5);
    expect(materialOf(n.layers[2], TEST_PRESETS, "neutron")).toBe("");
  });

  it("gives a layer a material and keeps its other numbers", () => {
    const m = starterModel(TEST_PRESETS, "neutron");
    const n = withMaterial(m, m.layers[1].id, "Silicon Oxide", TEST_PRESETS);
    expect(n.layers[1].sld.value).toBe(3.47e-6);
    expect(n.layers[1].thickness.value).toBe(200);
  });

  it("keeps the material name in a saved record only while the numbers are the material's", () => {
    const m = starterModel(TEST_PRESETS, "xray");
    expect(toModelLayers(m.layers, TEST_PRESETS, "xray")[1].preset).toBe("Nickel");
    const edited = m.layers.map((l, i) => (i === 1 ? { ...l, sld: { ...l.sld, value: 6e-5 } } : l));
    const row = toModelLayers(edited, TEST_PRESETS, "xray")[1];
    expect(row.preset).toBe("");
    expect(row.sld).toBe(6e-5);
  });

  it("writes fitted values by wire name: layers, a sample cell, globals", () => {
    let m = starterModel(TEST_PRESETS, "xray");
    m = { ...m, samples: [...m.samples, { id: "S2", label: "Sample 2" }], layers: m.layers.map((l, i) => (i === 1 ? { ...l, perSample: { S2: { thickness: { value: 150, vary: true, min: null, max: null } } } } : l)) };
    const n = applyFitted(m, { "L1.thickness": 187, "S2.L1.thickness": 120, "S2.L1.sld": 1, scale: 0.9, "L9.sld": 3 });
    expect(n.layers[1].thickness.value).toBe(187);
    expect(n.layers[1].thickness.vary).toBe(m.layers[1].thickness.vary);
    expect(n.layers[1].perSample.S2?.thickness?.value).toBe(120);
    expect(n.layers[1].perSample.S2?.sld).toBeUndefined();
    expect(n.globals.scale.value).toBe(0.9);
    expect(applyFitted(m, {})).toBe(m);
  });
});
