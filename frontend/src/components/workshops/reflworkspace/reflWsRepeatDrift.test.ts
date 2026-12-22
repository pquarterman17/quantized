// A repeat group's optional drift: what is sent, what comes back, what is saved, what the results call it, and a seeded
// random walk of edits (add, move, delete, group, ungroup, drift on and off) that the request always matches the rows shown.

import { describe, expect, it } from "vitest";

import { decodeWsModel } from "../reflectivity/reflFitWsCodec";
import { compile } from "./reflWsCompile";
import { applyFitted } from "./reflWsModelOps";
import { formatFitted, friendlyParam } from "./reflWsResults";
import { nameParameters } from "./reflWsStatus";
import { layer, makeModel } from "./modelPane.testkit";
import { deleteLayer, insertLayer, reorderLayer } from "../../../lib/reflWsLayerOps";
import { orderedGroups } from "../../../lib/reflWsRepeat";
import { groupRows, patchDrift, setDrift, ungroup, writeOut } from "../../../lib/reflWsRepeatOps";
import type { WsModel } from "./reflWsTypes";

const base = (): WsModel =>
  makeModel({ layers: [layer("amb", "Air", 0, 0), layer("cap", "Cap", 40), layer("a", "A", 30), layer("b", "B", 15), layer("buf", "Buffer", 60), layer("sub", "Si", 0, 2e-6)] });
const grouped = (count = 7): WsModel => (groupRows(base(), "A", ["a", "b"], count) as { model: WsModel }).model;
const gid = (m: WsModel): string => m.repeats![0].id;
const names = (m: WsModel): string[] => compile(m).params.map((p) => p.name);

describe("the drift in the request", () => {
  it("is absent until it is turned on, and turning it off takes it out again", () => {
    expect(names(grouped()).filter((n) => n.includes("drift"))).toEqual([]);
    const on = setDrift(grouped(), "A", gid(grouped()), true);
    const m = on;
    expect(names(m)).toEqual(expect.arrayContaining(["repeat1.thickness_drift", "repeat1.roughness_drift"]));
    expect(names(setDrift(m, "A", gid(m), false)).filter((n) => n.includes("drift"))).toEqual([]);
  });
  it("sends the values as typed (a fraction, and Å), fixed unless freed, with bounds a fit can use", () => {
    let m = setDrift(grouped(), "A", gid(grouped()), true);
    m = patchDrift(patchDrift(m, "A", gid(m), "thickness", { value: 0.02, vary: true }), "A", gid(m), "roughness", { value: 1.5 });
    const p = Object.fromEntries(compile(m).params.map((x) => [x.name, x]));
    expect(p["repeat1.thickness_drift"]).toMatchObject({ value: 0.02, vary: true, min: -0.5, max: 0.5 });
    expect(p["repeat1.roughness_drift"]).toMatchObject({ value: 1.5, vary: false });
    expect(compile(m).problems).toEqual([]);
  });
  it("a free roughness drift may use all the roughness its smoothest layer has", () => {
    const m0 = grouped();
    const rough = { ...m0, layers: m0.layers.map((l) => (l.id === "a" || l.id === "b" ? { ...l, roughness: { ...l.roughness, value: l.id === "a" ? 9 : 6 } } : l)) };
    const m = setDrift(rough, "A", gid(rough), true);
    expect(compile(m).params.find((p) => p.name === "repeat1.roughness_drift")).toMatchObject({ min: -12, max: 12 });
  });
  it("turning it off keeps the values for turning it on again", () => {
    let m = setDrift(grouped(), "A", gid(grouped()), true);
    m = patchDrift(m, "A", gid(m), "thickness", { value: 0.04 });
    m = setDrift(m, "A", gid(m), false);
    expect(m.repeats![0].drift).toMatchObject({ on: false, thickness: { value: 0.04 } });
    expect(setDrift(m, "A", gid(m), true).repeats![0].drift!.thickness.value).toBe(0.04);
  });
  it("counts the groups the way the server does: the second group's drift is repeat2", () => {
    let m = base();
    m = { ...m, layers: [...m.layers.slice(0, 5), layer("c", "C", 10), layer("d", "D", 12), ...m.layers.slice(5)] };
    m = (groupRows(m, "A", ["a", "b"], 3) as { model: WsModel }).model;
    m = (groupRows(m, "A", ["c", "d"], 4) as { model: WsModel }).model;
    const second = m.repeats!.find((g) => g.layerIds.includes("c"))!;
    m = setDrift(m, "A", second.id, true);
    expect(names(m).filter((n) => n.includes("drift"))).toEqual(["repeat2.thickness_drift", "repeat2.roughness_drift"]);
  });
  it("says what the server would refuse, before anything is sent", () => {
    let m = setDrift(grouped(), "A", gid(grouped()), true);
    expect(compile(patchDrift(m, "A", gid(m), "thickness", { value: 2.5 })).problems.join(" ")).toMatch(/between -200 % and 200 %/);
    m = patchDrift(m, "A", gid(m), "roughness", { value: 30 });
    expect(compile(m).problems.join(" ")).toMatch(/negative roughness/);
    expect(compile(setDrift(m, "A", gid(m), false)).problems).toEqual([]);
  });
  it("writes a fitted drift back to its group", () => {
    const m = setDrift(grouped(), "A", gid(grouped()), true);
    const out = applyFitted(m, { "repeat1.thickness_drift": 0.031, "repeat1.roughness_drift": -0.8 });
    expect(out.repeats![0].drift).toMatchObject({ thickness: { value: 0.031 }, roughness: { value: -0.8 } });
  });
});

describe("saved and reopened", () => {
  it("a model with a drift comes back exactly, drift off included", () => {
    let m = setDrift(grouped(), "A", gid(grouped()), true);
    m = patchDrift(m, "A", gid(m), "thickness", { value: 0.0125, vary: true, min: -0.1, max: 0.1 });
    for (const x of [m, setDrift(m, "A", gid(m), false)]) expect(decodeWsModel(JSON.parse(JSON.stringify(x)))).toEqual(x);
  });
  it("a model saved before drifts existed opens unchanged", () => {
    const m = grouped();
    expect(decodeWsModel(JSON.parse(JSON.stringify(m)))).toEqual(m);
    expect(decodeWsModel(JSON.parse(JSON.stringify(m))).repeats![0].drift).toBeUndefined();
  });
  it("a stored drift that is not a drift is refused", () => {
    const m = JSON.parse(JSON.stringify(grouped()));
    m.repeats[0].drift = { on: "yes" };
    expect(() => decodeWsModel(m)).toThrow();
  });
});

describe("results", () => {
  const ctx = { layerNames: ["Air", "A"], layerIds: [] };
  it("names the drifts in words and shows the thickness drift in percent", () => {
    expect(friendlyParam("repeat1.thickness_drift", ctx).label).toBe("Repeat 1 thickness drift");
    expect(friendlyParam("repeat2.roughness_drift", ctx).label).toBe("Repeat 2 roughness drift");
    expect(friendlyParam("B.repeat1.thickness_drift", ctx)).toMatchObject({ label: "Repeat 1 thickness drift", prefix: "Stack 2 " });
    expect(formatFitted("repeat1.thickness_drift", 0.0123, 0.0008, false)).toEqual({ valueText: "1.23", errorText: "± 0.08", unit: "%" });
    expect(formatFitted("repeat1.roughness_drift", 2.385, 0.21, false).unit).toBe("Å");
  });
});

describe("writing the group out", () => {
  it("applies the drift period by period (thickness times 1 + d u, roughness plus s u), so the table means the same stack", () => {
    let m = setDrift(grouped(5), "A", gid(grouped(5)), true);
    m = patchDrift(patchDrift(m, "A", gid(m), "thickness", { value: 0.2 }), "A", gid(m), "roughness", { value: 2 });
    const out = writeOut(m, "A", gid(m)) as WsModel;
    expect(out.repeats).toBeUndefined();
    const films = out.layers.slice(2, 12); // five periods of two rows after the cap
    films.forEach((l, i) => {
      const p = Math.floor(i / 2);
      const u = (p - 2) / 4;
      const own = i % 2 === 0 ? 30 : 15;
      expect(l.thickness.value).toBeCloseTo(own * (1 + 0.2 * u), 10);
      expect(l.roughness.value).toBeCloseTo(5 + 2 * u, 10);
    });
  });
});

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("a random walk of edits", () => {
  it("always compiles to a request that matches the rows shown", () => {
    let checked = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = rng(seed);
      const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
      let m = base();
      for (let step = 0; step < 60; step++) {
        const films = m.layers.slice(1, -1);
        const op = Math.floor(r() * 8);
        let next: WsModel | string = m;
        if (op === 0) next = insertLayer(m, pick(m.layers.slice(0, -1)).id)?.model ?? m;
        else if (op === 1 && films.length > 2) next = deleteLayer(m, pick(films).id);
        else if (op === 2) next = reorderLayer(m, pick(films).id, 1 + Math.floor(r() * films.length));
        else if (op === 3) {
          const at = 1 + Math.floor(r() * films.length);
          const ids = m.layers.slice(at, at + 1 + Math.floor(r() * 2)).filter((l) => l.id !== "sub").map((l) => l.id);
          const g = groupRows(m, "A", ids, 2 + Math.floor(r() * 9));
          next = typeof g === "string" ? g : g.model;
        } else if (op === 4 && m.repeats?.length) next = ungroup(m, "A", pick(m.repeats).id);
        else if (op === 5 && m.repeats?.length) {
          const g = pick(m.repeats);
          next = setDrift(m, "A", g.id, !(g.drift?.on ?? false));
        } else if (op === 6 && m.repeats?.length) {
          const g = pick(m.repeats);
          next = patchDrift(m, "A", g.id, pick(["thickness", "roughness"] as const), { value: Math.round(r() * 100) / 1000, vary: r() < 0.5 });
        }
        if (typeof next === "string") continue;
        m = next;
        const c = compile(m);
        const groups = orderedGroups(m.layers, m.repeats);
        expect(c.repeats.length).toBe(groups.length);
        groups.forEach(({ group, span }, k) => {
          // the request names the rows the table shows, in the table's order
          expect(c.repeats[k]).toMatchObject({ first: span.first, last: span.last, count: group.count });
          expect(m.layers.slice(span.first, span.last + 1).map((l) => l.id)).toEqual(group.layerIds);
          for (const kind of ["thickness", "roughness"] as const) {
            const sent = c.params.filter((p) => p.name === `repeat${k + 1}.${kind}_drift`);
            if (group.drift?.on) expect(sent).toMatchObject([{ value: group.drift[kind].value, vary: group.drift[kind].vary }]);
            else expect(sent).toEqual([]);
          }
        });
        const driftRows = c.params.filter((p) => /_drift$/.test(p.name));
        expect(driftRows.length).toBe(2 * groups.filter((g) => g.group.drift?.on).length);
        m.layers.forEach((l, i) => {
          if (i > 0 && i < m.layers.length - 1) expect(c.params.find((p) => p.name === `L${i}.thickness`)?.value).toBe(l.thickness.value);
        });
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});

it("server messages name a group's drift and top roughness in words", () => {
  const got = nameParameters({ tone: "warn", text: "parameters ended on a bound: repeat1.roughness_drift, B.repeat2.top_roughness" }, { layerNames: [], secondLayerNames: [] });
  expect(got.text).toBe("parameters ended on a bound: Repeat 1 roughness drift, Stack 2 Repeat 2 top roughness");
});
