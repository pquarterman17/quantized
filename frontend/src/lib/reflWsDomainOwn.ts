// Reflectometry workspace: the two forms of a second magnetic domain, and the switch between them. Pure: no React, no store.
//
// "Scaled copy" (`mixture.domain`): one factor and one angle for the whole domain. "Own magnetic profile" (`mixture.own`): each magnetic layer has
// its own magnetic SLD and angle; thickness, roughness, nuclear SLD and dead layers stay the first stack's (lib/reflWsDomain.ts derives both).
// A switch keeps every number: own values start as the copy's and are held; values the user has set are remembered for the way back, and so
// are the constraints that only the mode being left understands.

import { DOMAIN_MOMENT, isDomainTie, ownSeed, syncDomain } from "./reflWsDomain";
import { modelValues, secondNames } from "./reflWsDomainValues";
import { renumber } from "./reflWsLayerOps";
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
  const ids = m.layers.map((l) => l.id);
  const back = mix.aside ? renumber(mix.aside.constraints, { from: mix.aside.layers, to: ids }) : [];
  const taken = new Set(stay.map((c) => c.id));
  const restored = back.map((c, k) => (taken.has(c.id) ? { ...c, id: `${c.id}-kept${k}` } : c));
  return { constraints: [...stay, ...restored], aside: out.length ? { layers: ids, constraints: out } : undefined };
}

const isHeld = (p: WsParam): boolean => !p.vary && p.min === null && p.max === null;

/** What the user set, per value, by first-stack layer id (none: undefined). Everything else is seeded again on return. */
function typed(m: WsModel, mix: WsMixture): WsMixture["ownKept"] {
  const angle = (mix.moment ?? DOMAIN_MOMENT).angle.value;
  const cells: NonNullable<WsMixture["ownKept"]> = {};
  const named = secondNames(m, m.constraints.filter((c) => !isDomainTie(c)));
  m.layers.forEach((l, i) => {
    const second = mix.layers[i];
    if (!second || !mix.own?.includes(l.id)) return;
    // A value a constraint names stands still: it is remembered as it is, with the first-stack value it last followed.
    const paused = named(i, "msld") ? mix.from?.[l.id] : undefined;
    const msld = paused !== undefined || mix.from?.[l.id] === undefined || !isHeld(second.msld);
    const mangle = mix.turned?.includes(l.id) || !isHeld(second.mangle) || second.mangle.value !== angle;
    if (msld || mangle) cells[l.id] = { ...(paused === undefined ? {} : { from: paused }), ...(msld ? { msld: second.msld } : {}), ...(mangle ? { mangle: second.mangle } : {}) };
  });
  return Object.keys(cells).length ? cells : undefined;
}

/** The model with its second domain in the other form; `restored` says that the user's earlier own values are back. */
export function setProfileMode(m: WsModel, mode: ProfileMode): { model: WsModel; restored: boolean } {
  const mix = m.mixture;
  if (!mix || (mix.domain !== true && !mix.own) || mode === profileMode(m)) return { model: m, restored: false };
  const { domain: _d, own: _o, from: _f, turned: _t, ownKept, aside: _a, ...rest } = mix;
  if (mode === "copy") {
    const { constraints, aside } = swapAside(m, mix, onlyOwn);
    const kept = typed(m, mix);
    const next: WsMixture = { ...rest, domain: true, ...(kept ? { ownKept: kept } : {}), ...(aside ? { aside } : {}) };
    return { model: syncDomain({ ...m, mixture: next, constraints }), restored: false };
  }
  const { constraints, aside } = swapAside(m, mix, onlyCopy);
  const own = m.layers.flatMap((l) => (ownKept?.[l.id] ? [l.id] : []));
  const value = modelValues({ ...m, constraints }, constraints);
  const from: Record<string, number> = {};
  const layers = mix.layers.map((l, i): WsLayer => {
    const id = m.layers[i]?.id ?? "";
    const cell = ownKept?.[id];
    if (!cell) return l;
    const first = value(`L${i}.msld`);
    const seed = ownSeed(first, mix.moment ?? DOMAIN_MOMENT);
    if (!cell.msld) from[id] = first;
    else if (cell.from !== undefined) from[id] = cell.from;
    return { ...l, msld: cell.msld ?? seed.msld, mangle: cell.mangle ?? seed.mangle };
  });
  const turned = own.filter((id) => ownKept?.[id]?.mangle);
  const next: WsMixture = { ...rest, layers, own, from, ...(turned.length ? { turned } : {}), ...(aside ? { aside } : {}) };
  return { model: syncDomain({ ...m, mixture: next, constraints }), restored: own.length > 0 };
}

/** One own value edited (`at` is the layer's place in the stack). */
export function setOwnValue(m: WsModel, at: number, field: OwnField, patch: Partial<WsParam>): WsModel {
  const mix = m.mixture;
  const layer = mix?.own ? mix.layers[at] : undefined;
  if (!mix || !layer) return m;
  const next: WsParam = { ...layer[field], ...patch };
  // Setting the number it already has still makes it the user's.
  const theirs = field === "msld" ? mix.from?.[m.layers[at]?.id ?? ""] === undefined : mix.turned?.includes(m.layers[at]?.id ?? "");
  if (JSON.stringify(next) === JSON.stringify(layer[field]) && theirs) return m;
  // A value the user has set stops following the first stack.
  const { [m.layers[at]?.id ?? ""]: _set, ...others } = mix.from ?? {};
  const id = m.layers[at]?.id ?? "";
  const turned = field === "mangle" && !mix.turned?.includes(id) ? { turned: [...(mix.turned ?? []), id] } : {};
  return { ...m, mixture: { ...mix, ...turned, layers: mix.layers.map((l, i) => (i === at ? { ...l, [field]: next } : l)), ...(field === "msld" ? { from: others } : {}) } };
}
