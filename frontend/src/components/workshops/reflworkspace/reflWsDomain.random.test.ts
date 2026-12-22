// Seeded random edits of a model with a magnetic domain: whatever happens to the first stack (rows added, removed and
// moved, values and flags edited, constraints written) and to the domain's three numbers, the request the model compiles
// to must still say exactly what the model says. 300 random edits per seed, three seeds.

import { beforeEach, describe, expect, it } from "vitest";

import { setMoment, startDomain } from "../../../lib/reflWsDomain";
import type { LayerField, WsModel, WsParam } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { compile } from "./reflWsCompile";
import { setFraction } from "./reflWsMixtureOps";
import { makeModel } from "./modelPane.testkit";

const p = (value: number, vary = false): WsParam => ({ value, vary, min: null, max: null });
const spins = ["+", "+-", "-+", "-"] as const;
const data: WsModel["data"] = spins.map((spin, i) => ({ channel: { datasetId: "d", rCol: 1 + i, drCol: null, dqCol: null, dqIsFwhm: false, spin }, sample: "S1" as const }));

/** mulberry32: a small seeded generator, so a failure repeats. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const st = () => useReflWorkspace.getState();
const FIELDS: LayerField[] = ["thickness", "sld", "roughness", "msld"];

/** What the request must say about the model, line by line. */
function check(m: WsModel, step: string): void {
  const c = compile(m);
  expect(c.problems, step).toEqual([]);
  const by = new Map(c.params.map((r) => [r.name, r]));
  const mix = m.mixture!;
  expect(mix.layers.map((l) => l.id), step).toEqual(m.layers.map((l) => `dom-${l.id}`));
  m.layers.forEach((_l, i) => {
    for (const f of ["thickness", "sld", "roughness", "msld"] as const) {
      const b = by.get(`B.L${i}.${f}`);
      const a = by.get(`L${i}.${f}`);
      if (!a) continue; // a field the request does not carry for this layer (the substrate's thickness)
      expect(b, `${step}: B.L${i}.${f}`).toBeDefined();
      expect(b?.tie, `${step}: B.L${i}.${f}`).toBe(`L${i}.${f}`);
      expect(b?.vary).toBe(false);
    }
  });
  expect([...by.keys()].some((n) => /^B\.L\d+\.mangle$/.test(n)), step).toBe(false);
  const moment = mix.moment!;
  for (const [name, param] of [["mix.moment_scale", moment.scale], ["mix.moment_angle", moment.angle], ["mix.fraction", mix.fraction]] as const) {
    const r = by.get(name);
    expect(r, `${step}: ${name}`).toBeDefined();
    expect([r?.value, r?.vary], `${step}: ${name}`).toEqual([param.value, param.vary]);
    expect(r?.tie).toBeNull();
  }
  expect(moment.scale.value).toBeGreaterThanOrEqual(-1);
  expect(moment.scale.value).toBeLessThanOrEqual(1);
  expect(Math.abs(moment.angle.value)).toBeLessThanOrEqual(90);
  for (const name of ["mix.moment_scale", "mix.moment_angle"]) {
    const r = by.get(name)!;
    const lim = name === "mix.moment_scale" ? 1 : 90;
    expect(Math.abs(r.min!), name).toBeLessThanOrEqual(lim);
    expect(Math.abs(r.max!), name).toBeLessThanOrEqual(lim);
  }
}

describe.each([11, 22, 33])("random edits keep the request equal to the model (seed %i)", (seed) => {
  beforeEach(() => {
    const m = makeModel({ data });
    const film = { ...m.layers[1], msld: p(1.5e-6, true) };
    useReflWorkspace.setState({ model: startDomain({ ...m, layers: [m.layers[0], film, m.layers[2], m.layers[3]] }) });
  });

  it("300 edits", () => {
    const r = rng(seed);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
    for (let k = 0; k < 300; k++) {
      const m = st().model!;
      const film = m.layers.filter((_, i) => i > 0 && i < m.layers.length - 1);
      const op = pick(["add", "remove", "move", "value", "vary", "scale", "angle", "share", "bound"] as const);
      const id = pick(film).id;
      let label: string = op;
      if (op === "add") st().addLayer(pick(m.layers.slice(0, -1)).id);
      else if (op === "remove" && film.length > 1) st().removeLayer(id);
      else if (op === "move") st().moveLayer(id, 1 + Math.floor(r() * film.length));
      else if (op === "value") {
        const f = pick(FIELDS);
        st().updateLayerParam(id, f, { value: f === "msld" ? (r() - 0.3) * 3e-6 : f === "sld" ? 1e-6 + r() * 5e-6 : 5 + r() * 300 });
        label = `value ${f}`;
      } else if (op === "vary") st().updateLayerParam(id, pick(FIELDS), { vary: r() < 0.5 });
      else if (op === "scale") useReflWorkspace.setState({ model: setMoment(st().model!, "scale", { value: (r() - 0.5) * 4, ...(r() < 0.3 ? { vary: r() < 0.5 } : {}) }) });
      else if (op === "angle") useReflWorkspace.setState({ model: setMoment(st().model!, "angle", { value: (r() - 0.5) * 300, ...(r() < 0.3 ? { vary: r() < 0.5 } : {}) }) });
      else if (op === "share") useReflWorkspace.setState({ model: setFraction(st().model!, { value: r() * 1.4 - 0.2, vary: r() < 0.5 }) });
      else if (op === "bound") useReflWorkspace.setState({ model: setMoment(st().model!, pick(["scale", "angle"] as const), { [pick(["min", "max"] as const)]: (r() - 0.5) * 400 }) });
      check(st().model!, `seed ${seed} edit ${k} ${label}`);
    }
  });
});
