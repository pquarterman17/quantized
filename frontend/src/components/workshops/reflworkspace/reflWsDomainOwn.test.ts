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
import { applyFitted } from "./reflWsModelOps";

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
    for (const w of ["the second domain has no share of the area, so …", "a layer with no moment in the second domain: …", "the two domains have the same magnetisation, so …", "the data cannot tell the sign of the moment of the first domain across the field: …"]) expect(domainNote(w), w).not.toBeNull();
  });
});
