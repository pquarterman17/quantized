// Random sequences of the person's actions on a second domain with its own magnetic profile, through the real store and Undo,
// on a fixed list of seeds. After every action:
//   - a value the person set is what they set it to;
//   - every other second-domain value is what the scaled copy would send now (unless a constraint names it);
//   - every second-domain magnetic value in the request has a row on screen;
//   - every constraint the person wrote, in force or set aside, still names the layers it was written for (or went with them);
//   - switching to the scaled copy and back leaves every number of the request as it was;
//   - Undo gives back exactly the state before.

import { describe, expect, it } from "vitest";

import { isDomain, setMoment, startDomain } from "../../../lib/reflWsDomain";
import { profileMode, setOwnValue, setProfileMode } from "../../../lib/reflWsDomainOwn";
import { shownOwnLayers } from "../../../lib/reflWsDomainValues";
import type { WsConstraint, WsMixture, WsModel, WsParam } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { loadModel, makeModel } from "./modelPane.testkit";
import { compile } from "./reflWsCompile";
import { disableMixture, enableMixture } from "./reflWsMixtureOps";
import { end, undo, useReflUndo } from "./reflWsUndo";

const SEQUENCES = 300;
const STEPS = 24;

const p = (value: number, vary = false): WsParam => ({ value, vary, min: null, max: null });

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function start(): WsModel {
  const chan = (spin: "+" | "+-" | "-+" | "-", i: number): WsModel["data"][number] => ({ channel: { datasetId: "d", rCol: 1 + i, drCol: null, dqCol: null, dqIsFwhm: false, spin }, sample: "S1" });
  const m = makeModel({ data: (["+", "+-", "-+", "-"] as const).map(chan) });
  const layers = m.layers.map((l, i) => (i === 1 ? { ...l, msld: p(2e-6) } : i === 2 ? { ...l, msld: p(1e-6) } : l));
  return startDomain({ ...m, layers });
}

/** What the person did and may hold the app to. */
interface Said {
  msld: Record<string, number>;
  angle: Record<string, number>;
  /** By constraint id: the layer ids its target and expression name, in order. */
  wrote: Record<string, string[]>;
  stash: WsMixture | null;
}

const REF = /\b(?:B\.)?L(\d+)\./g;
const named = (c: WsConstraint, ids: readonly string[]): string[] => [...`${c.target} ${c.expr}`.matchAll(REF)].map((x) => (ids[Number(x[1])] ?? `?${x[1]}`).replace(/^dom-/, ""));
const model = (): WsModel => useReflWorkspace.getState().model as WsModel;

/** The constraints wherever they are kept, each with the layer ids its numbers count by. */
function kept(m: WsModel, stash: WsMixture | null): { c: WsConstraint; ids: string[] }[] {
  const now = m.layers.map((l) => l.id);
  const user = m.constraints.filter((c) => !/^(?:dom-tie-|mix-tie-dom-)/.test(c.id));
  const off = m.mixture ? undefined : stash?.off;
  const aside = (m.mixture ?? stash)?.aside;
  return [
    ...user.map((c) => ({ c, ids: now })),
    ...(off?.constraints.map((c) => ({ c, ids: off.layers })) ?? []),
    ...(aside?.constraints.map((c) => ({ c, ids: aside.layers })) ?? []),
  ];
}

function check(said: Said, where: string): void {
  const m = model();
  const ids = m.layers.map((l) => l.id);
  const have = new Map(kept(m, said.stash).map(({ c, ids: by }) => [c.id, named(c, by)]));
  for (const [id, wrote] of Object.entries(said.wrote)) {
    const alive = wrote.every((x) => ids.includes(x));
    // Off, a removed layer's constraint is dropped when the second domain comes back.
    if (alive) expect(have.get(id), `${where}: constraint ${id}`).toEqual(wrote);
    else if (m.mixture) expect(have.has(id), `${where}: constraint ${id} of a removed layer`).toBe(false);
  }
  const mix = m.mixture;
  if (!mix?.own) return;
  const request = compile(m);
  const rows = new Map(request.params.map((r) => [r.name, r]));
  const user = m.constraints.filter((c) => !/^(?:dom-tie-|mix-tie-dom-)/.test(c.id));
  const shown = shownOwnLayers(m);
  const moment = mix.moment!;
  m.layers.forEach((l, i) => {
    const second = mix.layers[i];
    const isNamed = (f: string): boolean => user.some((c) => new RegExp(`\\bB\\.L${i}\\.${f}\\b`).test(`${c.target} ${c.expr}`));
    if (l.id in said.msld) expect(second.msld.value, `${where}: typed mSLD of ${l.id}`).toBe(said.msld[l.id]);
    if (l.id in said.angle) expect(second.mangle.value, `${where}: typed angle of ${l.id}`).toBe(said.angle[l.id]);
    const b = rows.get(`B.L${i}.msld`);
    if (b && !(l.id in said.msld) && !isNamed("msld") && request.problems.length === 0) {
      const first = rows.get(`L${i}.msld`)!.value;
      const sends = mix.own!.includes(l.id) ? b.value : moment.scale.value * b.value;
      expect(sends * 1e6, `${where}: untouched mSLD of ${l.id}`).toBeCloseTo(moment.scale.value * first * 1e6, 8);
    }
    if (mix.own!.includes(l.id) && !(l.id in said.angle) && !isNamed("mangle")) expect(second.mangle.value, `${where}: untouched angle of ${l.id}`).toBe(moment.angle.value);
    if (b && !b.tie && (b.value !== 0 || b.vary)) expect(shown, `${where}: a row for ${l.id}`).toContain(i);
  });
}

/** Copy and back with nothing typed in between: the same request, number for number. */
function roundTrip(where: string): void {
  const m = model();
  if (!m.mixture?.own) return;
  const sent = (x: WsModel): Record<string, unknown> => Object.fromEntries(compile(x).params.map((q) => [q.name, [Number((q.value * 1e6).toPrecision(9)), q.vary, q.min, q.max]]));
  expect(sent(setProfileMode(setProfileMode(m, "copy").model, "own").model), `${where}: copy and back`).toEqual(sent(m));
}

function run(seed: number): void {
  const r = random(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  useReflUndo.setState({ past: [], base: null });
  loadModel(start());
  end();
  let said: Said = { msld: {}, angle: {}, wrote: {}, stash: null };
  const history: { model: WsModel; said: Said }[] = [];
  let serial = 0;
  const log: string[] = [];
  const write = (next: WsModel): void => {
    if (next !== model()) useReflWorkspace.setState({ model: next });
  };
  for (let step = 0; step < STEPS; step++) {
    end();
    const before = model();
    const was: Said = structuredClone(said);
    const m = before;
    const films = m.layers.slice(1, -1);
    const st = useReflWorkspace.getState();
    const own = m.mixture?.own !== undefined;
    const kind = pick(["add", "remove", "move", "first", "first", "fit", "constrain", "constrain", "release", "typed", "typed", "mode", "mode", "moment", "offon", "undo"]);
    log.push(kind);
    const where = `seed ${seed}, step ${step} (${log.slice(-6).join(" ")})`;
    if (kind === "add" && films.length < 5) st.addLayer(pick(m.layers.slice(0, -1)).id);
    else if (kind === "remove" && films.length > 1) st.removeLayer(pick(films).id);
    else if (kind === "move" && films.length > 1) st.moveLayer(pick(films).id, 1 + Math.floor(r() * films.length));
    else if (kind === "first" && films.length) st.updateLayerParam(pick(films).id, "msld", { value: pick([0, 1e-6, 2e-6, 3e-6]) });
    else if (kind === "fit" && films.length) {
      const l = pick(films);
      st.updateLayerParam(l.id, "msld", { vary: !l.msld.vary });
    } else if (kind === "constrain" && films.length > 1) {
      const used = new Set(Object.values(said.wrote).flat());
      const spare = films.filter((l) => !used.has(l.id));
      if (spare.length > 1) {
        const a = m.layers.indexOf(pick(spare));
        const b = m.layers.indexOf(pick(spare.filter((l) => l !== m.layers[a])));
        const [target, expr] = pick(own ? [[`L${a}.msld`, `0.5*L${b}.msld`], [`B.L${a}.msld`, `0.5*L${b}.msld`], [`L${a}.msld`, `2*B.L${b}.msld`], [`B.L${a}.mangle`, `L${b}.mangle + 10`]] : [[`L${a}.msld`, `0.5*L${b}.msld`]]);
        const c = { id: `c${++serial}`, target, expr };
        st.setConstraint(c);
        said.wrote[c.id] = named(c, m.layers.map((l) => l.id));
      }
    } else if (kind === "release") {
      const c = pick(m.constraints.filter((x) => x.id in said.wrote));
      if (c) {
        st.removeConstraint(c.id);
        delete said.wrote[c.id];
      }
    } else if (kind === "typed" && own) {
      const rows = shownOwnLayers(m).filter((i) => i > 0 && i < m.layers.length - 1);
      if (rows.length) {
        const i = pick(rows);
        const id = m.layers[i].id;
        if (r() < 0.6) {
          const value = pick([0, 4e-7, 1.8e-6, 5e-7]);
          write(setOwnValue(m, i, "msld", { value }));
          said.msld[id] = value;
        } else {
          const value = pick([30, 45, 90]);
          write(setOwnValue(m, i, "mangle", { value }));
          said.angle[id] = value;
        }
      }
    } else if (kind === "mode" && isDomain(m)) write(setProfileMode(m, profileMode(m) === "own" ? "copy" : "own").model);
    else if (kind === "moment" && m.mixture?.domain) write(setMoment(setMoment(m, "scale", { value: pick([0.5, 0.9, -0.7]) }), "angle", { value: pick([30, 60, 90]) }));
    else if (kind === "offon") {
      if (m.mixture) {
        const off = disableMixture(m);
        said.stash = off.stash;
        write(off.model);
      } else {
        const on = enableMixture(m, said.stash, "domain");
        said.stash = null;
        write(on);
      }
    } else if (kind === "undo" && history.length) {
      undo();
      const back = history.pop()!;
      expect(model(), `${where}: undo`).toEqual(back.model);
      said = back.said;
      check(said, where);
      continue;
    }
    // A removed layer takes what was said about it with it.
    const ids = new Set(model().layers.map((l) => l.id));
    for (const values of [said.msld, said.angle]) for (const id of Object.keys(values)) if (!ids.has(id)) delete values[id];
    for (const [id, wrote] of Object.entries(said.wrote)) if (model().mixture && !wrote.every((x) => ids.has(x))) delete said.wrote[id];
    if (model() !== before) history.push({ model: before, said: was });
    check(said, where);
    roundTrip(where);
  }
}

describe("random actions on a second domain with its own magnetic profile", () => {
  it(`holds its invariants over ${SEQUENCES} sequences`, () => {
    const failed: string[] = [];
    for (let seed = 1; seed <= SEQUENCES; seed++) {
      try {
        run(seed);
      } catch (e) {
        failed.push((e as Error).message.split("\n")[0]);
      }
    }
    expect(failed.length, `${failed.length} of ${SEQUENCES} sequences failed:\n${failed.slice(0, 12).join("\n")}`).toBe(0);
  }, 60_000);
});
