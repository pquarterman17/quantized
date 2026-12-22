// Reflectometry workspace: a second stack that is a MAGNETIC DOMAIN of the first (calc/refl_domain.py `domain_ties`).
// Pure: no React, no store.
//
// The two stacks are the same layers; only the direction of the magnetisation (and the share of the area each covers)
// can differ. So the second stack is not entered by hand: it is DERIVED from the first by `syncDomain`, which the store
// runs after every write of the model. The rule, which is all there is to remember:
//
//   While `mixture.domain` is on, the second stack always has the first stack's layers, in its order and with its repeat
//   groups. Every field except the angle is tied to the first stack's (a tie is a constraint whose id starts "dom-tie");
//   the second stack keeps only its own angles (by first-stack layer, so a layer keeps its angle when rows move) and the
//   share. A layer added to the first stack appears in the copy with the default angle; a layer removed takes its angle
//   with it; regrouping the first stack regroups the copy. Nothing in the copy can drift from the first stack.
//
// Constraints a user wrote about the second stack (`B.L2.mangle = ...`) are followed to the layer they named.

import { remapSecondRefs } from "./reflWsLayerOps";
import { orderedGroups } from "./reflWsRepeat";
import type { WsConstraint, WsLayer, WsMixture, WsModel, WsParam, WsRepeat } from "./reflWsModel";

export const DOMAIN_TIE = "dom-tie-";
/** The starting angle of a film layer of the second domain: across the guide field. */
export const DOMAIN_ANGLE = 90;
/** The share starts below one half and is bounded to it, so the two domains cannot trade places. */
export const DOMAIN_SHARE: WsParam = { value: 0.25, vary: true, min: 0, max: 0.5 };
const TIED = ["thickness", "sld", "isld", "roughness", "msld"] as const;

export const isDomainTie = (c: WsConstraint): boolean => c.id.startsWith(DOMAIN_TIE);
export const isDomain = (m: WsModel): boolean => m.mixture?.domain === true;
const twin = (id: string): string => `dom-${id}`;
const fixed = (p: WsParam): WsParam => (p.vary ? { ...p, vary: false } : p);

function copyLayer(l: WsLayer, i: number, own: WsLayer | undefined): WsLayer {
  const { graded: _g, knotSettings: _k, ...rest } = l;
  return {
    ...rest,
    id: twin(l.id),
    perSample: {},
    thickness: fixed(l.thickness),
    sld: fixed(l.sld),
    isld: fixed(l.isld),
    roughness: fixed(l.roughness),
    msld: fixed(l.msld),
    mangle: own?.mangle ?? { value: i > 0 ? DOMAIN_ANGLE : 0, vary: false, min: null, max: null },
  };
}

/** The ties that make the second stack the first one's twin: one constraint per layer field (a field the request does
 *  not carry is skipped when it compiles), and the top roughness of each repeat group that has one. */
export function domainTies(first: readonly WsLayer[], repeats: readonly WsRepeat[] | undefined): WsConstraint[] {
  const out: WsConstraint[] = [];
  const add = (target: string, expr: string): number => out.push({ id: `${DOMAIN_TIE}${target}`, target, expr });
  first.forEach((_, i) => TIED.forEach((f) => add(`B.L${i}.${f}`, `L${i}.${f}`)));
  orderedGroups(first, repeats).forEach(({ group }, k) => {
    if (group.topRoughness) add(`B.repeat${k + 1}.top_roughness`, `repeat${k + 1}.top_roughness`);
    if (group.drift?.on) {
      add(`B.repeat${k + 1}.thickness_drift`, `repeat${k + 1}.thickness_drift`);
      add(`B.repeat${k + 1}.roughness_drift`, `repeat${k + 1}.roughness_drift`);
    }
  });
  return out;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The model with its second stack brought back in line with the first (the same model when it already is, or when the
 *  second stack is not a domain). */
export function syncDomain(m: WsModel): WsModel {
  const mix = m.mixture;
  if (!mix?.domain) return m;
  const own = new Map(mix.layers.map((l) => [l.id, l]));
  const layers = m.layers.map((l, i) => copyLayer(l, i, own.get(twin(l.id))));
  const repeats = m.repeats?.map((g) => ({ ...g, id: twin(g.id), layerIds: g.layerIds.map(twin), ...(g.topRoughness ? { topRoughness: fixed(g.topRoughness) } : {}), ...(g.drift ? { drift: { on: g.drift.on, thickness: fixed(g.drift.thickness), roughness: fixed(g.drift.roughness) } } : {}) }));
  const user = m.constraints.filter((c) => !isDomainTie(c));
  const at = new Map(layers.map((l, i) => [l.id, i]));
  const followed = same(mix.layers.map((l) => l.id), layers.map((l) => l.id)) ? user : remapSecondRefs(user, (i) => at.get(mix.layers[i]?.id ?? "") ?? null);
  const constraints = [...followed, ...domainTies(m.layers, m.repeats)];
  const { repeats: _old, ...rest } = mix;
  if (same(mix.layers, layers) && same(mix.repeats, repeats) && same(m.constraints, constraints)) return m;
  return { ...m, mixture: { ...rest, layers, ...(repeats?.length ? { repeats } : {}) }, constraints };
}

/** Turn the second stack on as a domain of the first (`kept`: the domain the user set aside, with its angles and share). */
export function startDomain(m: WsModel, kept?: WsMixture | null): WsModel {
  const mixture: WsMixture = kept?.domain ? kept : { layers: [], fraction: { ...DOMAIN_SHARE }, domain: true };
  return syncDomain({ ...m, mixture });
}

/** Why a first stack cannot have a domain copy (null when it can). A graded layer would be copied as a flat one: a different stack. */
export function domainProblem(m: WsModel): string | null {
  if (!isDomain(m)) return null;
  return m.layers.some((l, i) => i > 0 && i < m.layers.length - 1 && l.graded) ? "A graded layer cannot have a magnetic-domain copy: make it a plain layer or turn the second stack off." : null;
}
