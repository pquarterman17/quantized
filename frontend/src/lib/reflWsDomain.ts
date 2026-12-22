// Reflectometry workspace: a second stack that is a MAGNETIC DOMAIN of the first (calc/refl_domain.py `domain_ties`).
// Pure: no React, no store.
//
// The two stacks are the same layers; the second domain's magnetisation is the first's scaled and turned as a whole:
// one size factor (`mixture.moment.scale`, -1 to 1) and one angle from the field (`moment.angle`, -90 to 90), the same for
// every layer, and the share of the area it covers. So the second stack is not entered by hand: it is DERIVED from the
// first by `syncDomain`, which the store runs after every write of the model. The rule, which is all there is to remember:
//
//   While `mixture.domain` is on, the second stack always has the first stack's layers, in its order and with its repeat
//   groups. Every field is tied to the first stack's (a tie is a constraint whose id starts "dom-tie"); the second stack
//   keeps only the factor, the angle and the share. A layer added to the first stack appears in the copy; a layer removed
//   takes its copy with it; regrouping the first stack regroups the copy. Nothing in the copy can drift from the first stack.
//
// Constraints a user wrote about the second stack (`B.L2.mangle = ...`) are followed to the layer they named.

import { remapSecondRefs } from "./reflWsLayerOps";
import { orderedGroups } from "./reflWsRepeat";
import { DEAD_FIELDS } from "./reflWsDead";
import type { WsConstraint, WsLayer, WsMixture, WsModel, WsMoment, WsParam, WsRepeat } from "./reflWsModel";

export const DOMAIN_TIE = "dom-tie-";
/** The share starts below one half and is bounded to it, so the two domains cannot trade places. */
export const DOMAIN_SHARE: WsParam = { value: 0.25, vary: true, min: 0, max: 0.5 };
/** The factor starts at 0.9 and is fitted; the angle starts across the guide field and is fixed (bounded 0 to 90 once freed,
 *  because the mirror image of an angle fits as well). */
export const DOMAIN_MOMENT: WsMoment = { scale: { value: 0.9, vary: true, min: -1, max: 1 }, angle: { value: 90, vary: false, min: 0, max: 90 } };
/** What the server accepts: the factor from -1 to 1, the angle from -90 to 90 degrees. */
export const MOMENT_RANGE = { scale: [-1, 1], angle: [-90, 90] } as const;
const TIED = ["thickness", "sld", "isld", "roughness", "msld"] as const;

export const isDomainTie = (c: WsConstraint): boolean => c.id.startsWith(DOMAIN_TIE);
export const isDomain = (m: WsModel): boolean => m.mixture?.domain === true;
const twin = (id: string): string => `dom-${id}`;
const fixed = (p: WsParam): WsParam => (p.vary ? { ...p, vary: false } : p);

function copyLayer(l: WsLayer): WsLayer {
  const { graded: _g, knotSettings: _k, ...rest } = l;
  return {
    ...rest,
    id: twin(l.id),
    perSample: {},
    kept: undefined,
    thickness: fixed(l.thickness),
    sld: fixed(l.sld),
    isld: fixed(l.isld),
    roughness: fixed(l.roughness),
    msld: fixed(l.msld),
    mangle: { value: 0, vary: false, min: null, max: null }, // the angle is the domain's one (`moment.angle`), not the layer's
    // A dead layer the first stack declares is declared by its copy too (tied below): the two stacks are the same layers.
    ...(l.dead_above ? { dead_above: fixed(l.dead_above) } : {}),
    ...(l.dead_below ? { dead_below: fixed(l.dead_below) } : {}),
  };
}

/** The ties that make the second stack the first one's twin: one constraint per layer field (a field the request does
 *  not carry is skipped when it compiles), and the top roughness of each repeat group that has one. */
export function domainTies(first: readonly WsLayer[], repeats: readonly WsRepeat[] | undefined): WsConstraint[] {
  const out: WsConstraint[] = [];
  const add = (target: string, expr: string): number => out.push({ id: `${DOMAIN_TIE}${target}`, target, expr });
  first.forEach((l, i) => {
    TIED.forEach((f) => add(`B.L${i}.${f}`, `L${i}.${f}`));
    DEAD_FIELDS.forEach((f) => l[f] && add(`B.L${i}.${f}`, `L${i}.${f}`));
  });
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
  const layers = m.layers.map(copyLayer);
  const repeats = m.repeats?.map((g) => ({ ...g, id: twin(g.id), layerIds: g.layerIds.map(twin), ...(g.topRoughness ? { topRoughness: fixed(g.topRoughness) } : {}), ...(g.drift ? { drift: { on: g.drift.on, thickness: fixed(g.drift.thickness), roughness: fixed(g.drift.roughness) } } : {}) }));
  const user = m.constraints.filter((c) => !isDomainTie(c));
  const at = new Map(layers.map((l, i) => [l.id, i]));
  const followed = same(mix.layers.map((l) => l.id), layers.map((l) => l.id)) ? user : remapSecondRefs(user, (i) => at.get(mix.layers[i]?.id ?? "") ?? null);
  const constraints = [...followed, ...domainTies(m.layers, m.repeats)];
  const { repeats: _old, ...rest } = mix;
  const moment = mix.moment ?? DOMAIN_MOMENT;
  if (same(mix.layers, layers) && same(mix.repeats, repeats) && same(m.constraints, constraints) && mix.moment) return m;
  return { ...m, mixture: { ...rest, layers, moment, ...(repeats?.length ? { repeats } : {}) }, constraints };
}

/** Turn the second stack on as a domain of the first (`kept`: the domain the user set aside, with its factor, angle and share). */
export function startDomain(m: WsModel, kept?: WsMixture | null): WsModel {
  const mixture: WsMixture = kept?.domain ? kept : { layers: [], fraction: { ...DOMAIN_SHARE }, moment: { scale: { ...DOMAIN_MOMENT.scale }, angle: { ...DOMAIN_MOMENT.angle } }, domain: true };
  return syncDomain({ ...m, mixture });
}

const clamp = (x: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, x));

/** One of the second domain's two numbers edited: its value and bounds are held inside what the server accepts. */
export function setMoment(m: WsModel, which: "scale" | "angle", patch: Partial<WsParam>): WsModel {
  const mix = m.mixture;
  if (!mix?.domain) return m;
  const range = MOMENT_RANGE[which];
  const cur = (mix.moment ?? DOMAIN_MOMENT)[which];
  const next: WsParam = { ...cur, ...patch };
  if (patch.value != null) next.value = clamp(patch.value, range);
  if (patch.min != null) next.min = clamp(patch.min, range);
  if (patch.max != null) next.max = clamp(patch.max, range);
  const lo = next.min ?? range[0];
  const hi = next.max ?? range[1];
  if (lo >= hi) return m;
  next.value = clamp(next.value, [lo, hi]);
  if (JSON.stringify(next) === JSON.stringify(cur) && mix.moment) return m;
  return { ...m, mixture: { ...mix, moment: { ...(mix.moment ?? DOMAIN_MOMENT), [which]: next } } };
}

/** Why a first stack cannot have a domain copy (null when it can). A graded layer would be copied as a flat one: a different stack. */
export function domainProblem(m: WsModel): string | null {
  if (!isDomain(m)) return null;
  return m.layers.some((l, i) => i > 0 && i < m.layers.length - 1 && l.graded) ? "A graded layer cannot have a magnetic-domain copy: make it a plain layer or turn the second stack off." : null;
}
