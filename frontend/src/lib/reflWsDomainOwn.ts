// Reflectometry workspace: the two forms of a second magnetic domain, and the switch between them. Pure: no React, no store.
//
// "Scaled copy" (`mixture.domain`): one factor and one angle for the whole domain. "Own magnetic profile" (`mixture.own`): each magnetic layer has
// its own magnetic SLD and angle; thickness, roughness, nuclear SLD and dead layers stay the first stack's (lib/reflWsDomain.ts derives both).
// A switch keeps every number: own values start as the copy's and are held; values the user has set are remembered for the way back, and so
// are the constraints that only the mode being left understands.

import { DOMAIN_MOMENT, isDomainTie, ownSeed, syncDomain, twin } from "./reflWsDomain";
import { modelValues } from "./reflWsDomainValues";
import { remapSecondRefs } from "./reflWsLayerOps";
import type { WsConstraint, WsLayer, WsMixture, WsModel, WsParam } from "./reflWsModel";

export type ProfileMode = "copy" | "own";
export type OwnField = "msld" | "mangle";

export const profileMode = (m: WsModel): ProfileMode => (m.mixture?.own ? "own" : "copy");

/** A constraint the other mode cannot read, on either side of it: the copy's factor and angle, or (leaving the own profile) a second-stack magnetic value. */
const onlyCopy = (c: WsConstraint): boolean => /\bmix\.moment_(?:scale|angle)\b/.test(`${c.target} ${c.expr}`);
const onlyOwn = (c: WsConstraint): boolean => /\bB\.\w+\.(?:msld|mangle)\b/.test(`${c.target} ${c.expr}`);

/** The constraints after a switch: those `leaving` picks are set aside, and the ones set aside before come back. */
function swapAside(m: WsModel, mix: WsMixture, leaving: (c: WsConstraint) => boolean): { constraints: WsConstraint[]; aside: WsMixture["aside"] } {
  const user = m.constraints.filter((c) => !isDomainTie(c));
  const out = user.filter(leaving);
  const stay = user.filter((c) => !leaving(c));
  const ids = mix.layers.map((l) => l.id);
  const back = mix.aside
    ? remapSecondRefs(mix.aside.constraints, (i) => {
        const at = ids.indexOf(mix.aside?.layers[i] ?? "");
        return at < 0 ? null : at;
      })
    : [];
  const taken = new Set(stay.map((c) => c.id));
  const restored = back.map((c, k) => (taken.has(c.id) ? { ...c, id: `${c.id}-kept${k}` } : c));
  return { constraints: [...stay, ...restored], aside: out.length ? { layers: ids, constraints: out } : undefined };
}

const differs = (a: WsParam, seed: WsParam): boolean => a.vary || a.min !== null || a.max !== null || a.value !== seed.value;

/** The own values to remember, by first-stack layer id: all of them when any is not what a fresh start would give, else none. */
function typed(m: WsModel, mix: WsMixture): WsMixture["ownKept"] {
  const value = modelValues(m, m.constraints.filter((c) => !isDomainTie(c)));
  const cells: NonNullable<WsMixture["ownKept"]> = {};
  let any = false;
  m.layers.forEach((l, i) => {
    const second = mix.layers[i];
    if (!second || !mix.own?.includes(l.id)) return;
    const from = mix.from?.[l.id];
    const seed = ownSeed(value(`L${i}.msld`), mix.moment ?? DOMAIN_MOMENT);
    any ||= from === undefined || differs(second.msld, seed.msld) || differs(second.mangle, seed.mangle);
    cells[l.id] = { msld: second.msld, mangle: second.mangle, ...(from !== undefined ? { from } : {}) };
  });
  return any ? cells : undefined;
}

/** The model with its second domain in the other form; `restored` says that the user's earlier own values are back. */
export function setProfileMode(m: WsModel, mode: ProfileMode): { model: WsModel; restored: boolean } {
  const mix = m.mixture;
  if (!mix || (mix.domain !== true && !mix.own) || mode === profileMode(m)) return { model: m, restored: false };
  const { domain: _d, own: _o, from: _f, ownKept, aside: _a, ...rest } = mix;
  if (mode === "copy") {
    const { constraints, aside } = swapAside(m, mix, onlyOwn);
    const kept = typed(m, mix);
    const next: WsMixture = { ...rest, domain: true, ...(kept ? { ownKept: kept } : {}), ...(aside ? { aside } : {}) };
    return { model: syncDomain({ ...m, mixture: next, constraints }), restored: false };
  }
  const { constraints, aside } = swapAside(m, mix, onlyCopy);
  const own = m.layers.flatMap((l) => (ownKept?.[l.id] ? [l.id] : []));
  const layers = mix.layers.map((l): WsLayer => {
    const id = own.find((x) => twin(x) === l.id);
    const cell = id ? ownKept?.[id] : undefined;
    return cell ? { ...l, msld: cell.msld, mangle: cell.mangle } : l;
  });
  const from = Object.fromEntries(own.flatMap((id) => (ownKept?.[id]?.from !== undefined ? [[id, ownKept[id].from as number]] : [])));
  const next: WsMixture = { ...rest, layers, own, from, ...(aside ? { aside } : {}) };
  return { model: syncDomain({ ...m, mixture: next, constraints }), restored: own.length > 0 };
}

/** One own value edited (`at` is the layer's place in the stack). */
export function setOwnValue(m: WsModel, at: number, field: OwnField, patch: Partial<WsParam>): WsModel {
  const mix = m.mixture;
  const layer = mix?.own ? mix.layers[at] : undefined;
  if (!mix || !layer) return m;
  const next: WsParam = { ...layer[field], ...patch };
  if (JSON.stringify(next) === JSON.stringify(layer[field]) && (field !== "msld" || mix.from?.[m.layers[at]?.id ?? ""] === undefined)) return m;
  // A value the user has set stops following the first stack.
  const { [m.layers[at]?.id ?? ""]: _set, ...others } = mix.from ?? {};
  return { ...m, mixture: { ...mix, layers: mix.layers.map((l, i) => (i === at ? { ...l, [field]: next } : l)), ...(field === "msld" ? { from: others } : {}) } };
}
