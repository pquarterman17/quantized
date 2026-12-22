import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it } from "vitest";

import { DOMAIN_ANGLE, DOMAIN_TIE, domainProblem, isDomainTie, startDomain, syncDomain } from "../../../lib/reflWsDomain";
import type { WsModel, WsParam } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { compile, type WireParam } from "./reflWsCompile";
import { loadModel, makeModel } from "./modelPane.testkit";
import { disableMixture, enableMixture, patchSecond } from "./reflWsMixtureOps";
import { groupRows } from "../../../lib/reflWsRepeatOps";

const p = (value: number, vary = false, min: number | null = null, max: number | null = null): WsParam => ({ value, vary, min, max });
const chan = (spin: WsModel["data"][number]["channel"]["spin"], i: number): WsModel["data"][number] => ({
  channel: { datasetId: "d", rCol: 1 + i, drCol: null, dqCol: null, dqIsFwhm: false, spin },
  sample: "S1",
});
const FOUR = (["+", "+-", "-+", "-"] as const).map((s, i) => chan(s, i));

/** The first stack: a magnetic film (free thickness, free msld and angle) and a cap. */
function first(): WsModel {
  const m = makeModel({ data: FOUR });
  const film = { ...m.layers[1], thickness: p(100, true), msld: p(1.5e-6, true), mangle: p(0, true, -20, 20) };
  return { ...m, layers: [m.layers[0], film, m.layers[2], m.layers[3]] };
}
const domain = (m: WsModel = first()): WsModel => startDomain(m);
const rows = (m: WsModel): Map<string, WireParam> => new Map(compile(m).params.map((r) => [r.name, r]));

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "../../../../../tests/fixtures/refl_domain_ties.json");

describe("a magnetic domain is the same result as domain_ties (calc/refl_domain.py)", () => {
  it("the first stack's request rows are the fixture's input", () => {
    const mine = compile(first()).params.map((r) => ({ name: r.name, value: r.value, vary: r.vary, min: r.min, max: r.max, tie: r.tie }));
    if (process.env.QZ_WRITE_DOMAIN_FIXTURE) writeFileSync(FIXTURE, JSON.stringify({ first: mine }, null, 2) + "\n");
    expect(mine).toEqual(JSON.parse(readFileSync(FIXTURE, "utf-8")).first);
  });

  it("every second-stack row matches the rows domain_ties builds from them (the share differs on purpose: 0 to 0.5)", () => {
    const fx = JSON.parse(readFileSync(FIXTURE, "utf-8")) as { expected: Record<string, unknown>[] };
    const got = rows(domain());
    for (const e of fx.expected) {
      const name = String(e.name);
      const r = got.get(name);
      expect(r, name).toBeDefined();
      if (name === "mix.fraction") {
        expect([r?.min, r?.max, r?.vary]).toEqual([0, 0.5, true]);
        continue;
      }
      if (name.endsWith(".mangle")) {
        // The one deliberate difference: domain_ties gives the second angle the first one's fit flag and bounds, which
        // would make two free angles and a share (a family of equal fits). Here it starts fixed, in default bounds.
        expect({ tie: r?.tie ?? null, value: r?.value, vary: r?.vary }, name).toEqual({ tie: null, value: e.value, vary: false });
        continue;
      }
      expect({ vary: r?.vary, tie: r?.tie ?? null, value: r?.value, min: r?.min, max: r?.max }, name).toEqual({ vary: e.vary, tie: e.tie ?? null, value: e.value, min: e.min, max: e.max });
    }
    expect([...got.keys()].filter((n) => n.startsWith("B.") || n === "mix.fraction").sort()).toEqual(fx.expected.map((e) => String(e.name)).sort());
  });
});

describe("what is free", () => {
  it("only the angle and the share are the second domain's own", () => {
    const own = compile(domain()).params.filter((r) => (r.name.startsWith("B.") || r.name === "mix.fraction") && !r.tie).map((r) => r.name);
    expect(own.sort()).toEqual(["B.L1.mangle", "B.L2.mangle", "B.L3.mangle", "mix.fraction"]);
    expect(compile(domain()).params.filter((r) => r.name.startsWith("B.") && r.vary)).toEqual([]);
    expect(rows(domain()).get("B.L1.mangle")?.value).toBe(DOMAIN_ANGLE);
  });

  it("the ties are not listed among the user's constraints, and the model compiles without problems", () => {
    const m = domain();
    expect(m.constraints.length).toBeGreaterThan(0);
    expect(m.constraints.every(isDomainTie)).toBe(true);
    expect(compile(m).problems).toEqual([]);
  });
});

describe("when the first stack changes, the copy follows (never a silent mismatch)", () => {
  beforeEach(() => loadModel(domain()));
  const st = () => useReflWorkspace.getState();
  const second = () => st().model!.mixture!.layers;

  it("a value edit shows in the copy", () => {
    st().updateLayerParam("a", "thickness", { value: 130 });
    expect(rows(st().model!).get("B.L1.thickness")?.value).toBe(130);
  });

  it("an added layer appears in the copy with the default angle, the others keep theirs", () => {
    useReflWorkspace.setState({ model: patchSecond(st().model!, "dom-a", "mangle", { value: 33 }) });
    expect(second()[1].mangle.value).toBe(33);
    st().addLayer("a");
    const m = st().model!;
    expect(m.layers).toHaveLength(5);
    expect(second()).toHaveLength(5);
    expect(second().map((l) => l.id)).toEqual(m.layers.map((l) => `dom-${l.id}`));
    expect(second()[1].mangle.value).toBe(33);
    expect(second()[2].mangle.value).toBe(DOMAIN_ANGLE);
    expect(compile(m).problems).toEqual([]);
  });

  it("a removed layer takes its angle with it; a reordered one keeps its own angle", () => {
    st().updateLayerParam("b", "thickness", { value: 321 });
    // the second stack's angle of layer b is its own
    useReflWorkspace.setState({ model: patchSecond(st().model!, "dom-b", "mangle", { value: 77 }) });
    st().moveLayer("b", 1);
    const m = st().model!;
    expect(m.layers.map((l) => l.id)).toEqual(["amb", "b", "a", "sub"]);
    expect(second().map((l) => [l.id, l.mangle.value])[1]).toEqual(["dom-b", 77]);
    expect(rows(m).get("B.L1.thickness")?.value).toBe(321);
    expect(rows(m).get("B.L1.mangle")?.value).toBe(77);
    st().removeLayer("b");
    expect(second().map((l) => l.id)).toEqual(["dom-amb", "dom-a", "dom-sub"]);
    expect(compile(st().model!).problems).toEqual([]);
  });

  it("a constraint on the copy follows the layer it named", () => {
    st().setConstraint({ id: "mine", target: "B.L2.mangle", expr: "B.L1.mangle" });
    st().moveLayer("b", 1);
    const c = st().model!.constraints.find((x) => x.id === "mine");
    expect([c?.target, c?.expr]).toEqual(["B.L1.mangle", "B.L2.mangle"]);
    st().removeLayer("b");
    expect(st().model!.constraints.find((x) => x.id === "mine")).toBeUndefined();
  });

  it("repeat groups carry over, and regrouping the first stack regroups the copy", () => {
    const m = st().model!;
    const grouped = groupRows(m, "A", ["a", "b"], 5);
    expect(typeof grouped).toBe("object");
    useReflWorkspace.setState({ model: (grouped as { model: WsModel }).model });
    const after = st().model!;
    expect(after.mixture!.repeats?.map((g) => g.layerIds)).toEqual([["dom-a", "dom-b"]]);
    expect(after.mixture!.repeats?.[0].count).toBe(5);
    const wire = compile(after).repeats;
    expect(wire.map((r) => [r.first, r.last, r.count, r.stack ?? "A"])).toEqual([[1, 2, 5, "A"], [1, 2, 5, "B"]]);
  });
});

describe("turning it off and on, and the one thing a copy cannot do", () => {
  it("the second stack set aside keeps its angle and share, and comes back in line with the first", () => {
    let m = domain();
    m = { ...m, mixture: { ...m.mixture!, fraction: p(0.3, true, 0, 0.5), layers: m.mixture!.layers.map((l) => (l.id === "dom-a" ? { ...l, mangle: p(55, true, 0, 180) } : l)) } };
    const off = disableMixture(m);
    expect(off.model.mixture).toBeUndefined();
    expect(off.model.constraints.some(isDomainTie)).toBe(false);
    const edited = { ...off.model, layers: off.model.layers.map((l) => (l.id === "a" ? { ...l, thickness: p(222) } : l)) };
    const back = enableMixture(edited, off.stash, "bare");
    expect(back.mixture?.domain).toBe(true);
    expect(back.mixture?.fraction.value).toBe(0.3);
    expect(rows(back).get("B.L1.mangle")).toMatchObject({ value: 55, vary: true });
    expect(rows(back).get("B.L1.thickness")?.value).toBe(222);
  });

  it("a graded layer cannot be copied: said, not computed", () => {
    const m = first();
    const g = { ...m, layers: m.layers.map((l, i) => (i === 2 ? { ...l, graded: { knots: [1e-6, 2e-6], method: "pchip" as const } } : l)) };
    const d = domain(g);
    expect(domainProblem(d)).toMatch(/graded/);
    expect(compile(d).problems.join(" ")).toMatch(/graded/);
    expect(domainProblem(first())).toBeNull();
  });

  it("syncDomain leaves a model that is not a domain, and one already in line, as it is", () => {
    const m = first();
    expect(syncDomain(m)).toBe(m);
    const d = domain();
    expect(syncDomain(d)).toBe(d);
    expect(DOMAIN_TIE).toBe("dom-tie-");
  });
});

describe("a domain tie the request cannot carry", () => {
  it("is skipped when neither stack has the value, and refused when only one has it", () => {
    const m = domain();
    expect(compile(m).problems).toEqual([]); // L0.thickness, the substrate's thickness: carried by neither stack
    // A tie to a row that does not exist in the first stack would leave the second stack with its own free-standing value.
    const broken = { ...m, constraints: [...m.constraints.filter((c) => c.target !== "B.L1.sld"), { id: `${DOMAIN_TIE}B.L1.sld`, target: "B.L1.sld", expr: "L9.sld" }] };
    expect(compile(broken).problems.length).toBeGreaterThan(0);
  });

  it("follows a value the user constrained in the first stack", () => {
    const m = first();
    const con = { ...m, constraints: [{ id: "c1", target: "L2.roughness", expr: "L1.roughness" }, { id: "c2", target: "L2.sld", expr: "2 * L1.sld" }] };
    const c = compile(domain(con));
    expect(c.problems).toEqual([]);
    const by = new Map(c.params.map((r) => [r.name, r]));
    expect(by.get("B.L2.roughness")?.tie).toBe("L2.roughness");
    expect(by.get("B.L2.sld")?.value).toBe(by.get("L2.sld")?.value);
  });
});
