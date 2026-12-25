import { describe, expect, it } from "vitest";

import { domainProblem, isDomainTie, OWN_ONE_SET, startDomain, syncDomain } from "../../../lib/reflWsDomain";
import { profileMode, setOwnValue, setProfileMode } from "../../../lib/reflWsDomainOwn";
import type { WsModel, WsParam } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { decodeWsModel } from "../reflectivity/reflFitWsCodec";
import { loadModel, makeModel } from "./modelPane.testkit";
import { compile, type WireParam } from "./reflWsCompile";
import { domainNote } from "./reflWsDomainNotes";
import { disableMixture, enableMixture } from "./reflWsMixtureOps";
import { groupRows } from "../../../lib/reflWsRepeatOps";
import { applyFitted } from "./reflWsModelOps";
import { shownOwnLayers } from "../../../lib/reflWsDomainValues";

const p = (value: number, vary = false, min: number | null = null, max: number | null = null): WsParam => ({ value, vary, min, max });
const chan = (spin: WsModel["data"][number]["channel"]["spin"], i: number): WsModel["data"][number] => ({ channel: { datasetId: "d", rCol: 1 + i, drCol: null, dqCol: null, dqIsFwhm: false, spin }, sample: "S1" });
const FOUR = (["+", "+-", "-+", "-"] as const).map((s, i) => chan(s, i));

/** A magnetic film (fitted) and a cap without a moment. */
function first(): WsModel {
  const m = makeModel({ data: FOUR });
  const film = { ...m.layers[1], thickness: p(100, true), msld: p(1.5e-6, true), mangle: p(10, true, -20, 20) };
  return { ...m, layers: [m.layers[0], film, m.layers[2], m.layers[3]] };
}
const own = (m: WsModel = startDomain(first())): WsModel => setProfileMode(m, "own").model;
const rows = (m: WsModel): Map<string, WireParam> => new Map(compile(m).params.map((r) => [r.name, r]));
const reopen = (m: WsModel): WsModel => decodeWsModel(JSON.parse(JSON.stringify(m)));

describe("a second domain with its own magnetic profile", () => {
  it("starts from the scaled copy's numbers, held, with the structure tied and no factor or angle sent", () => {
    const m = own();
    expect(profileMode(m)).toBe("own");
    const r = rows(m);
    expect(compile(m).problems).toEqual([]);
    expect(r.get("B.L1.msld")).toMatchObject({ value: 1.35e-6, vary: false, tie: null });
    expect(r.get("B.L1.mangle")).toMatchObject({ value: 90, vary: false, tie: null });
    expect(r.get("B.L1.thickness")?.tie).toBe("L1.thickness");
    expect(r.get("B.L1.sld")?.tie).toBe("L1.sld");
    expect(r.get("B.L1.roughness")?.tie).toBe("L1.roughness");
    expect(r.get("B.L2.msld")?.tie).toBe("L2.msld"); // no moment: nothing of its own
    expect([...r.keys()].filter((n) => n.startsWith("mix."))).toEqual(["mix.fraction"]);
  });

  it("takes a value, a fit box, limits and fitted values, and keeps them when the first stack changes", () => {
    let m = own();
    m = setOwnValue(m, 1, "msld", { value: 0.7e-6, vary: true, min: 0, max: 2e-6 });
    m = setOwnValue(m, 1, "mangle", { vary: true });
    expect(rows(m).get("B.L1.msld")).toMatchObject({ value: 0.7e-6, vary: true, min: 0, max: 2e-6 });
    expect(rows(m).get("B.L1.mangle")).toMatchObject({ vary: true, min: 0, max: 180 });
    const edited = { ...m, layers: m.layers.map((l, i) => (i === 1 ? { ...l, msld: p(3e-6, true), thickness: p(130, true) } : l)) };
    const after = rows(syncDomain(edited));
    expect(after.get("B.L1.msld")?.value).toBe(0.7e-6);
    expect(after.get("B.L1.thickness")?.value).toBe(130);
    expect(rows(syncDomain(applyFitted(m, { "B.L1.msld": 0.9e-6, "B.L1.mangle": 33 }))).get("B.L1.msld")?.value).toBe(0.9e-6);
  });

  it("a layer that becomes magnetic afterwards gets the copy's values", () => {
    const m = own();
    const edited = syncDomain({ ...m, layers: m.layers.map((l, i) => (i === 2 ? { ...l, msld: p(2e-6) } : l)) });
    expect(rows(edited).get("B.L2.msld")).toMatchObject({ value: 1.8e-6, tie: null });
  });

  it("switching back gives the copy's request exactly, and typed values come back", () => {
    const copy = startDomain(first());
    expect(compile(setProfileMode(own(copy), "copy").model).params).toEqual(compile(copy).params);
    expect(setProfileMode(own(copy), "copy").model.mixture?.ownKept).toBeUndefined(); // nothing typed: seeded again next time
    const typed = setOwnValue(own(copy), 1, "msld", { value: 0.4e-6 });
    const back = setProfileMode(typed, "copy").model;
    expect(rows(back).get("B.L1.msld")?.tie).toBe("L1.msld");
    const again = setProfileMode(back, "own");
    expect(again.restored).toBe(true);
    expect(rows(again.model).get("B.L1.msld")?.value).toBe(0.4e-6);
  });

  it("sets aside the constraints the other form cannot read, and brings them back", () => {
    const copy = startDomain(first());
    const tiedAngle: WsModel = { ...copy, constraints: [...copy.constraints, { id: "constraint-1", target: "scale", expr: "mix.moment_scale" }] };
    const a = own(tiedAngle);
    expect(a.constraints.filter((c) => !isDomainTie(c))).toEqual([]);
    expect(compile(a).problems).toEqual([]);
    const withOwn: WsModel = { ...a, constraints: [...a.constraints, { id: "constraint-2", target: "B.L1.mangle", expr: "L1.mangle + 90" }] };
    expect(rows(withOwn).get("B.L1.mangle")?.value).toBe(100);
    const back = setProfileMode(withOwn, "copy").model;
    expect(back.constraints.filter((c) => !isDomainTie(c)).map((c) => c.target)).toEqual(["scale"]);
    expect(compile(back).problems).toEqual([]);
    expect(setProfileMode(back, "own").model.constraints.filter((c) => !isDomainTie(c)).map((c) => c.target)).toEqual(["B.L1.mangle"]);
  });

  it("is refused with several data sets, in one sentence", () => {
    const m = own();
    const two: WsModel = { ...m, samples: [...m.samples, { id: "S2", label: "700 mT" }], data: [...m.data, { ...chan("+", 0), sample: "S2" }] };
    expect(domainProblem(two)).toBe(OWN_ONE_SET);
    expect(compile(two).problems).toContain(OWN_ONE_SET);
  });

  it("survives the second domain being turned off and on", () => {
    const typed = setOwnValue(own(), 1, "msld", { value: 0.4e-6 });
    const off = disableMixture(typed);
    expect(off.model.constraints).toEqual([]);
    const on = enableMixture(off.model, off.stash, "domain");
    expect(rows(syncDomain(on)).get("B.L1.msld")?.value).toBe(0.4e-6);
  });

  it("is written with a saved fit and read back with the same request", () => {
    const typed = setOwnValue(own(), 1, "mangle", { value: 45, vary: true });
    const kept = setProfileMode(typed, "copy").model;
    for (const m of [typed, kept]) {
      const r = reopen(m);
      expect(r.mixture).toEqual(m.mixture);
      expect(compile(syncDomain(r)).params).toEqual(compile(m).params);
    }
  });

  it("opens, without the own-profile field, as an ordinary second stack with the same request", () => {
    const typed = setOwnValue(own(), 1, "mangle", { value: 45, vary: true });
    const stored = JSON.parse(JSON.stringify(typed)) as { mixture: Record<string, unknown> };
    delete stored.mixture.own;
    expect(compile(decodeWsModel(stored)).params).toEqual(compile(typed).params);
  });

  it("is kept by the store on every write", () => {
    loadModel(own());
    useReflWorkspace.getState().updateLayerParam(first().layers[1].id, "thickness", { value: 140 });
    expect(rows(useReflWorkspace.getState().model as WsModel).get("B.L1.thickness")?.value).toBe(140);
  });

  it("shortens the server's sentences for this form", () => {
    expect(domainNote("the angles of the two domains (L1.mangle, B.L1.mangle) and the share cannot all be fitted: with the same size of moment in every layer of both domains …")).toMatch(/Same size of moment/);
    for (const w of ["the second domain has no share of the area, so …", "a layer with no moment in the second domain: …", "the two domains have the same magnetisation, so …", "a value the data do not determine in one domain agrees with its twin …", "the data cannot tell the sign of the moment of the first domain across the field: …"]) expect(domainNote(w), w).not.toBeNull();
  });
});

describe("an own value starts from, and while untouched follows, what the model gives for the first domain", () => {
  const half = { id: "constraint-1", target: "L2.msld", expr: "0.5*L1.msld" };
  const constrained = (typedCell: number): WsModel => {
    const m = first();
    return startDomain({ ...m, layers: m.layers.map((l, i) => (i === 2 ? { ...l, msld: p(typedCell) } : l)), constraints: [half] });
  };
  const second = (m: WsModel, i = 2): number | undefined => rows(m).get(`B.L${i}.msld`)?.value;
  const state = (): WsModel => useReflWorkspace.getState().model as WsModel;

  it("takes a moment a constraint defines, never the stale typed cell", () => {
    for (const cell of [0, 3e-6]) expect(second(own(constrained(cell))), String(cell)).toBeCloseTo(0.675e-6, 12);
    const later = own();
    expect(second(syncDomain({ ...later, constraints: [...later.constraints, half] }))).toBeCloseTo(0.675e-6, 12);
    const m = own(constrained(0));
    expect(second(syncDomain({ ...m, layers: m.layers.map((l, i) => (i === 1 ? { ...l, msld: p(3e-6, true) } : l)) }))).toBeCloseTo(1.35e-6, 12);
    expect(shownOwnLayers(m)).toContain(2);
  });

  it("follows a typed edit of a new layer, and lets a layer made non-magnetic drop out", () => {
    loadModel(own());
    const { addLayer, updateLayerParam } = useReflWorkspace.getState();
    addLayer(state().layers[1].id);
    const id = state().layers[2].id;
    expect(second(state())).toBeCloseTo(1.35e-6, 12);
    updateLayerParam(id, "msld", { value: 0, vary: false }); // the new row copied the film's Fit box
    expect(rows(state()).get("B.L2.msld")?.tie).toBe("L2.msld");
    expect(shownOwnLayers(state())).not.toContain(2);
    updateLayerParam(id, "msld", { value: 3e-6 });
    expect(second(state())).toBeCloseTo(2.7e-6, 12);
  });

  it("never moves a typed, fitted or limited value, and loading fitted values moves nothing", () => {
    for (const patch of [{ value: 1.35e-6 }, { vary: true }, { max: 5e-6 }]) {
      const m = setOwnValue(own(), 1, "msld", patch);
      const edited = syncDomain({ ...m, layers: m.layers.map((l, i) => (i === 1 ? { ...l, msld: p(0) } : l)) });
      expect(second(edited, 1), JSON.stringify(patch)).toBe(1.35e-6);
      expect(shownOwnLayers(edited)).toContain(1);
    }
    const fitted = syncDomain(applyFitted(own(), { "L1.msld": 3e-6 }));
    expect(second(fitted, 1)).toBe(1.35e-6);
    expect(second(syncDomain({ ...fitted, layers: fitted.layers.map((l, i) => (i === 1 ? { ...l, msld: p(2e-6, true) } : l)) }), 1)).toBeCloseTo(1.8e-6, 12);
    // the person never set it, so a switch to the copy and back takes it from the current first stack
    expect(second(setProfileMode(setProfileMode(fitted, "copy").model, "own").model, 1)).toBeCloseTo(2.7e-6, 12);
  });

  it("sets aside every constraint naming a second-domain magnetic value, on either side", () => {
    for (const expr of ["2*B.L1.msld", "B.L2.msld"]) {
      const a = own();
      const withIt = syncDomain({ ...a, constraints: [...a.constraints, { id: "constraint-1", target: "L1.msld", expr }] });
      const copy = setProfileMode(withIt, "copy").model;
      expect(copy.constraints.filter((c) => !isDomainTie(c)), expr).toEqual([]);
      expect(compile(copy).problems, expr).toEqual([]);
      expect(setProfileMode(copy, "own").model.constraints.filter((c) => !isDomainTie(c)).map((c) => c.expr)).toEqual([expr]);
    }
  });

  it("brings its constraints back when turned off and on, following renumbered layers", () => {
    const a = own();
    const m = syncDomain({ ...a, constraints: [...a.constraints, { id: "constraint-1", target: "B.L1.msld", expr: "0.5*L1.msld" }] });
    const off = disableMixture(m);
    expect(off.model.constraints).toEqual([]);
    const on = syncDomain(enableMixture(off.model, off.stash, "domain"));
    expect(on.constraints.filter((c) => !isDomainTie(c))).toEqual([{ id: "constraint-1", target: "B.L1.msld", expr: "0.5*L1.msld" }]);
    expect(rows(on).get("B.L1.msld")?.value).toBeCloseTo(0.75e-6, 12);
    // a layer put in above while it was off
    const moved = { ...off.model, layers: [off.model.layers[0], { ...off.model.layers[2], id: "new-layer" }, ...off.model.layers.slice(1)] };
    const later = syncDomain(enableMixture(moved, off.stash, "domain"));
    expect(later.constraints.filter((c) => !isDomainTie(c))).toEqual([{ id: "constraint-1", target: "B.L2.msld", expr: "0.5*L2.msld" }]);
  });
});

describe("repeats and drift with an own magnetic profile", () => {
  it("ties the second stack's group and drift, and gives each member its own values", () => {
    const m = first();
    const stack = { ...m, layers: m.layers.map((l, i) => (i === 2 ? { ...l, msld: p(0.5e-6) } : l)) };
    const grouped = groupRows(stack, "A", [stack.layers[1].id, stack.layers[2].id], 5);
    if (typeof grouped === "string") throw new Error(grouped);
    const drifted: WsModel = { ...grouped.model, repeats: grouped.model.repeats?.map((g) => ({ ...g, drift: { on: true, thickness: p(0.02, true), roughness: p(0) } })) };
    const c = compile(own(startDomain(drifted)));
    expect(c.problems).toEqual([]);
    const by = new Map(c.params.map((r) => [r.name, r]));
    expect(by.get("B.repeat1.thickness_drift")?.tie).toBe("repeat1.thickness_drift");
    expect([1, 2].map((i) => by.get(`B.L${i}.msld`)?.value)).toEqual([1.35e-6, 4.5e-7]);
    expect([1, 2].map((i) => by.get(`B.L${i}.thickness`)?.tie)).toEqual(["L1.thickness", "L2.thickness"]);
    expect(c.repeats).toHaveLength(2);
  });
});

