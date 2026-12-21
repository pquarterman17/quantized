// The second stack of a mixture: what turning it on and off does, and that its default ties follow the
// substrate when the stack changes. Wire names are checked against compile (what the server reads).

import { describe, expect, it } from "vitest";

import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { compile } from "./reflWsCompile";
import { addSecondLayer, disableMixture, enableMixture, moveSecondLayer, patchSecond, removeSecondLayer, setFraction } from "./reflWsMixtureOps";
import { applyFitted, starterModel } from "./reflWsModelOps";

const base = () => starterModel(TEST_PRESETS, "neutron");
const names = (m: ReturnType<typeof base>) => compile(m).params.map((p) => p.name);
const tie = (m: ReturnType<typeof base>, name: string) => compile(m).params.find((p) => p.name === name)?.tie;

describe("mixture ops", () => {
  it("on: a bare second stack, its share, and the default ties of its incident medium and substrate", () => {
    const m = enableMixture(base(), null, "bare");
    expect(m.mixture?.layers).toHaveLength(2);
    expect(names(m)).toEqual(expect.arrayContaining(["B.L1.sld", "mix.fraction"]));
    expect(tie(m, "B.L0.sld")).toBe("L0.sld");
    expect(tie(m, "B.L1.sld")).toBe("L2.sld"); // the substrate of the second stack follows the first stack's (3 layers: L2)
    expect(tie(m, "B.L1.roughness")).toBe("L2.roughness");
    expect(compile(m).problems).toEqual([]);
  });

  it("a copy starts with the first stack's rows", () => {
    const m = enableMixture(base(), null, "copy");
    expect(m.mixture?.layers.map((l) => l.thickness.value)).toEqual([0, 200, 0]);
  });

  it("off keeps the second stack for on: nothing entered is thrown away", () => {
    let m = enableMixture(base(), null, "copy");
    const film = m.mixture!.layers[1];
    m = patchSecond(m, film.id, "thickness", { value: 77, vary: true });
    m = setFraction(m, { value: 0.3 });
    const off = disableMixture(m);
    expect(off.model.mixture).toBeUndefined();
    expect(off.model.constraints.some((c) => /B\./.test(c.target))).toBe(false);
    expect(names(off.model).some((n) => n.startsWith("B.") || n === "mix.fraction")).toBe(false); // nothing is sent
    const back = enableMixture(off.model, off.stash, "bare");
    expect(back.mixture?.layers[1].thickness).toMatchObject({ value: 77, vary: true });
    expect(back.mixture?.fraction.value).toBe(0.3);
  });

  it("adding a second-stack film shifts the substrate ties; removing and moving keep them on the substrate", () => {
    let m = enableMixture(base(), null, "copy");
    const added = addSecondLayer(m, m.mixture!.layers[1].id)!;
    m = added.model;
    expect(m.mixture!.layers).toHaveLength(4);
    expect(m.mixture!.layers[2].id).toBe(added.id);
    expect(tie(m, "B.L3.sld")).toBe("L2.sld");
    expect(names(m)).not.toContain("B.L4.sld");
    m = moveSecondLayer(m, added.id, 1);
    expect(tie(m, "B.L3.sld")).toBe("L2.sld");
    m = removeSecondLayer(m, added.id);
    expect(m.mixture!.layers).toHaveLength(3);
    expect(tie(m, "B.L2.sld")).toBe("L2.sld");
    expect(compile(m).problems).toEqual([]);
  });

  it("bounds the share to 0..1 on the wire, and a fit writes the share and the second stack's values back", () => {
    const m = enableMixture(base(), null, "copy");
    expect(compile(m).params.find((p) => p.name === "mix.fraction")).toMatchObject({ value: 0.1, vary: true, min: 0, max: 1 });
    const applied = applyFitted(m, { "mix.fraction": 0.4, "B.L1.thickness": 123 });
    expect(applied.mixture?.fraction.value).toBe(0.4);
    expect(applied.mixture?.layers[1].thickness.value).toBe(123);
    expect(applied.layers[1].thickness.value).toBe(200); // the first stack is untouched
  });

  it("several samples refuse the mixture, in plain words", () => {
    const m = enableMixture({ ...base(), samples: [...base().samples, { id: "S2", label: "Sample 2" }], data: [{ channel: { datasetId: "d", rCol: 1, drCol: null, dqCol: null, dqIsFwhm: false, spin: "none" }, sample: "S2" }] }, null, "bare");
    expect(compile(m).problems.join(" ")).toMatch(/mixture of two stacks cannot be fitted together with several samples/);
  });
});
