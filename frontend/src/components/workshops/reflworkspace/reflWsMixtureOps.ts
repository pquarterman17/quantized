// Reflectometry workspace: edits of the optional second stack ("mixture of two stacks that do not
// interfere", calc/refl_mixture.py). Pure: no React, no store.
//
// The second stack is `model.mixture` (layers + share). Its parameters are `B.L{i}.{field}` and
// `mix.fraction` on the wire, and its incident medium and substrate follow the first stack's through
// the default ties (constraints whose id starts "mix-tie"). Turning the mixture OFF removes it from the
// model so nothing is sent, and hands the second stack back as a `stash` the caller keeps; turning it
// ON again restores that stash, so an entered second stack is never thrown away by a click.

import type { LayerField, WsConstraint, WsLayer, WsMixture, WsModel, WsParam } from "../../../lib/reflWsModel";
import { isDomainMix, isDomainTie, setMoment, startDomain } from "../../../lib/reflWsDomain";
import { remapSecondRefs, deleteLayer, insertLayer, remapConstraints, mixtureDefaultTies, patchLayerParam, renameLayer, reorderLayer } from "../../../lib/reflWsLayerOps";

export type MixtureStart = "bare" | "copy" | "domain";

const TIE = "mix-tie";
const isDefaultTie = (c: WsConstraint): boolean => c.id.startsWith(TIE) || isDomainTie(c);
const FRACTION: WsParam = { value: 0.1, vary: true, min: 0, max: 1 };

/** The second stack as a model of its own, so the first stack's layer operations apply to it. */
const asModel = (m: WsModel, mix: WsMixture): WsModel => ({ ...m, layers: mix.layers, samples: [m.samples[0]], constraints: [], data: [], mixture: undefined, repeats: mix.repeats });

/** The second stack with the rows (and groups) a layer operation on `asModel` produced. */
const back = (mix: WsMixture, next: WsModel): WsMixture => {
  const { repeats: _old, ...rest } = mix;
  return { ...rest, layers: next.layers, ...(next.repeats ? { repeats: next.repeats } : {}) };
};

export { remapSecondRefs, setMoment };

const idMap = (before: WsLayer[], after: WsLayer[]): ((i: number) => number | null) => (i) => {
  const at = after.findIndex((l) => l.id === before[i]?.id);
  return at < 0 ? null : at;
};

/** The starting second stack: bare incident medium and substrate, or a copy of the first stack (flat layers). */
export function startSecond(m: WsModel, how: MixtureStart): WsMixture {
  const base = how === "copy" || m.layers.length < 3 ? m.layers : [m.layers[0], m.layers[m.layers.length - 1]];
  const layers = base.map((l, i) => ({ ...l, id: `mix-layer-${i}`, graded: undefined, knotSettings: undefined, perSample: {} }));
  const repeats = how === "copy" ? m.repeats?.map((g) => ({ ...g, layerIds: g.layerIds.map((x) => `mix-layer-${m.layers.findIndex((l) => l.id === x)}`) })) : undefined;
  return { layers, fraction: { ...FRACTION }, ...(repeats ? { repeats } : {}) };
}

/** Turn the mixture on: the stash if the user had one, else a fresh second stack; its default ties come with it, and the
 *  constraints turning it off had removed come back (counted by layer id: the first stack may have changed meanwhile). */
export function enableMixture(m: WsModel, stash: WsMixture | null, how: MixtureStart): WsModel {
  if (m.mixture) return m;
  const { off, ...kept } = stash ?? { off: undefined };
  const second = stash ? (kept as WsMixture) : null;
  const back = off
    ? remapConstraints(off.constraints, (i) => {
        const at = m.layers.findIndex((l) => l.id === off.layers[i]);
        return at < 0 ? null : at;
      })
    : [];
  const set = new Set(back.map((c) => c.target));
  const base = back.length ? { ...m, constraints: [...m.constraints.filter((c) => !set.has(c.target)), ...back] } : m;
  if (isDomainMix(second) || (!second && how === "domain")) return startDomain(base, second);
  const mixture = second ?? startSecond(base, how === "copy" ? "copy" : "bare");
  const ties = mixtureDefaultTies(base.layers.length, mixture.layers.length);
  const own = new Set(base.constraints.map((c) => c.target));
  return { ...base, mixture, constraints: [...base.constraints, ...ties.filter((t) => !own.has(t.target))] };
}

/** Turn it off: the model without it, and the second stack to keep, with the constraints that go with it. */
export function disableMixture(m: WsModel): { model: WsModel; stash: WsMixture | null } {
  if (!m.mixture) return { model: m, stash: null };
  const { mixture, ...rest } = m;
  const gone = (c: WsConstraint): boolean => /\bB\.|\bmix\./.test(`${c.target} ${c.expr}`);
  const user = m.constraints.filter((c) => !isDefaultTie(c) && gone(c));
  const stash: WsMixture = { ...mixture, ...(user.length ? { off: { layers: m.layers.map((l) => l.id), constraints: user } } : {}) };
  return { model: { ...rest, constraints: m.constraints.filter((c) => !gone(c) && !isDefaultTie(c)) }, stash };
}

const withSecond = (m: WsModel, mix: WsMixture | null, constraints = m.constraints): WsModel => (mix ? { ...m, mixture: mix, constraints } : m);

/** The second stack of a magnetic domain is derived from the first (lib/reflWsDomain.ts): only its moment and share are its own. */
const derived = (m: WsModel): boolean => isDomainMix(m.mixture);

export function patchSecond(m: WsModel, layerId: string, field: LayerField, patch: Partial<WsParam>): WsModel {
  if (!m.mixture || derived(m)) return m;
  const next = patchLayerParam(asModel(m, m.mixture), layerId, field, patch);
  return next.layers === m.mixture.layers && next.repeats === m.mixture.repeats ? m : withSecond(m, back(m.mixture, next));
}

export function renameSecond(m: WsModel, layerId: string, name: string): WsModel {
  if (!m.mixture || derived(m)) return m;
  const next = renameLayer(asModel(m, m.mixture), layerId, name);
  return next.layers === m.mixture.layers && next.repeats === m.mixture.repeats ? m : withSecond(m, back(m.mixture, next));
}

export function addSecondLayer(m: WsModel, afterId: string): { model: WsModel; id: string } | null {
  if (!m.mixture || derived(m)) return null;
  const r = insertLayer(asModel(m, m.mixture), afterId);
  if (!r) return null;
  const id = `mix-${r.id}`;
  const layers = r.model.layers.map((l) => (l.id === r.id ? { ...l, id } : l));
  const at = layers.findIndex((l) => l.id === id);
  const map = (i: number): number => (i >= at ? i + 1 : i);
  return { model: withSecond(m, back(m.mixture, { ...r.model, layers, repeats: r.model.repeats?.map((g) => ({ ...g, layerIds: g.layerIds.map((x) => (x === r.id ? id : x)) })) }), remapSecondRefs(m.constraints, map)), id };
}

export function removeSecondLayer(m: WsModel, layerId: string): WsModel {
  if (!m.mixture || derived(m)) return m;
  const next = deleteLayer(asModel(m, m.mixture), layerId);
  if (next.layers === m.mixture.layers) return m;
  return withSecond(m, back(m.mixture, next), remapSecondRefs(m.constraints, idMap(m.mixture.layers, next.layers)));
}

export function moveSecondLayer(m: WsModel, layerId: string, toIndex: number): WsModel {
  if (!m.mixture || derived(m)) return m;
  const next = reorderLayer(asModel(m, m.mixture), layerId, toIndex);
  if (next.layers === m.mixture.layers) return m;
  return withSecond(m, back(m.mixture, next), remapSecondRefs(m.constraints, idMap(m.mixture.layers, next.layers)));
}

export function setFraction(m: WsModel, patch: Partial<WsParam>): WsModel {
  if (!m.mixture) return m;
  const cur = m.mixture.fraction;
  const unit = (x: number | null | undefined): number | null | undefined => (x == null ? x : Math.min(1, Math.max(0, x)));
  const next = { ...cur, ...patch, ...("value" in patch ? { value: unit(patch.value) as number } : {}), ...("min" in patch ? { min: unit(patch.min) as number | null } : {}), ...("max" in patch ? { max: unit(patch.max) as number | null } : {}) };
  if (next.value === cur.value && next.vary === cur.vary && next.min === cur.min && next.max === cur.max) return m;
  return withSecond(m, { ...m.mixture, fraction: next });
}

/** The second stack replaced by a loaded slab table (neutron SLDs, as the legacy loader did). */
export function loadSecond(m: WsModel, layers: WsLayer[]): WsModel {
  if (!m.mixture || derived(m)) return m;
  return withSecond(m, { fraction: m.mixture.fraction, layers: layers.map((l, i) => ({ ...l, id: `mix-layer-${i}`, graded: undefined, perSample: {} })) }, [...remapSecondRefs(m.constraints, () => null), ...mixtureDefaultTies(m.layers.length, layers.length)]);
}

/** A loaded first stack (a slabs file) with the second stack the model already had: its default ties follow the new rows, and a magnetic domain is copied from the new layers. */
export function withSecondKept(loaded: WsModel, kept: WsModel): WsModel {
  if (!kept.mixture) return { ...loaded, data: kept.data };
  if (isDomainMix(kept.mixture)) {
    // Another stack: values of an own magnetic profile (and what was set aside) belong to the old rows.
    const { ownKept: _k, aside: _a, ...mix } = kept.mixture;
    return startDomain({ ...loaded, data: kept.data, mixture: { ...mix, ...(mix.own ? { own: [], layers: [] } : {}) }, constraints: [] });
  }
  return { ...loaded, data: kept.data, mixture: kept.mixture, constraints: mixtureDefaultTies(loaded.layers.length, kept.mixture.layers.length) };
}
