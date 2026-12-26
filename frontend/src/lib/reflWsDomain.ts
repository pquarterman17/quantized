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
// With `mixture.own` instead (lib/reflWsDomainOwn.ts switches), the copy is structural only: each magnetic layer of the second stack keeps its own
// magnetic SLD and angle. A layer that becomes magnetic starts at factor x what the model gives for the first stack (constraints and ties applied)
// and at the domain's angle, held. Until the user types, fits, limits or constrains it, the SLD follows that value (`mixture.from`).
//
// Constraints name layers by number; the layer operations renumber them (reflWsLayerOps `relayer`) before this reads the model.

import { modelValues, secondNames } from "./reflWsDomainValues";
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

/** Own-profile ties are named as an ordinary second stack's, which is what a release without that mode takes them for. */
export const OWN_TIE = "mix-tie-dom-";
export const isDomainTie = (c: WsConstraint): boolean => c.id.startsWith(DOMAIN_TIE) || c.id.startsWith(OWN_TIE);
export const isDomainMix = (mix: WsMixture | null | undefined): boolean => mix?.domain === true || mix?.own !== undefined;
export const isDomain = (m: WsModel): boolean => isDomainMix(m.mixture);
export const twin = (id: string): string => `dom-${id}`;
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
export function domainTies(first: readonly WsLayer[], repeats: readonly WsRepeat[] | undefined, own?: readonly string[]): WsConstraint[] {
  const out: WsConstraint[] = [];
  const add = (target: string, expr: string): number => out.push({ id: `${own ? OWN_TIE : DOMAIN_TIE}${target}`, target, expr });
  first.forEach((l, i) => {
    TIED.forEach((f) => (f === "msld" && own?.includes(l.id)) || add(`B.L${i}.${f}`, `L${i}.${f}`));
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

/** What a layer's own values start as: the scaled copy it has now (factor x the model's first-stack value `first`, at the domain's angle), held. */
export function ownSeed(first: number, moment: WsMoment): Pick<WsLayer, "msld" | "mangle"> {
  const plain = (value: number): WsParam => ({ value, vary: false, min: null, max: null });
  return { msld: plain(Number((moment.scale.value * first).toPrecision(12))), mangle: plain(moment.angle.value) };
}

const free = (p: WsParam): boolean => !p.vary && p.min === null && p.max === null;

/** The own-profile second stack's layers, the ids that have values of their own and which of those still follow the first stack. A layer
 *  is one of them when either domain may have a moment there; one whose values are all still the app's drops out when neither does. */
function ownLayers(m: WsModel, mix: WsMixture, had: readonly string[]): { layers: WsLayer[]; own: string[]; from: Record<string, number> } {
  const prev = new Map(mix.layers.map((l) => [l.id, l]));
  const user = m.constraints.filter((c) => !isDomainTie(c));
  const value = modelValues(m, user);
  const named = secondNames(m, user);
  const moment = mix.moment ?? DOMAIN_MOMENT;
  const own: string[] = [];
  const from: Record<string, number> = {};
  const layers = m.layers.map((l, i) => {
    const copy = copyLayer(l);
    const at = value(`L${i}.msld`);
    const first = Number.isFinite(at) ? at : l.msld.value;
    const tied = named(i, "msld");
    const magnetic = first !== 0 || l.msld.vary || tied || user.some((c) => c.target === `L${i}.msld`);
    const was = had.includes(l.id) ? prev.get(copy.id) : undefined;
    const seed = ownSeed(first, moment);
    if (!was) {
      if (!magnetic) return copy;
      own.push(l.id);
      from[l.id] = first;
      return { ...copy, ...seed };
    }
    // A constraint naming the value pauses the following; it does not end it (`from` keeps the value it last took).
    const last = mix.from?.[l.id];
    const follows = last !== undefined && free(was.msld);
    const msld = follows && !tied && last !== first ? seed.msld : was.msld;
    const theirs = mix.turned?.includes(l.id) || !free(was.mangle) || was.mangle.value !== moment.angle.value;
    if (follows && !magnetic && !theirs && !named(i, "mangle")) return copy;
    own.push(l.id);
    if (follows) from[l.id] = tied ? last : first;
    return { ...copy, msld, mangle: was.mangle };
  });
  return { layers, own, from };
}

/** Values the fit wrote into the first stack move no own value: the followers now count from the new ones. */
export function rebaseOwn(m: WsModel): WsModel {
  const mix = m.mixture;
  if (!mix?.own || !mix.from) return m;
  const value = modelValues(m, m.constraints.filter((c) => !isDomainTie(c)));
  const from = Object.fromEntries(
    Object.entries(mix.from).map(([id, was]) => {
      const at = value(`L${m.layers.findIndex((l) => l.id === id)}.msld`);
      return [id, Number.isFinite(at) ? at : was];
    }),
  );
  return { ...m, mixture: { ...mix, from } };
}

/** The model with its second stack brought back in line with the first (the same model when it already is, or when the
 *  second stack is not a domain). A layer that just got values of its own can change what a constraint reading them
 *  gives, so it is derived until it holds still. */
export function syncDomain(m: WsModel): WsModel {
  let at = derive(m);
  for (let k = 0; k < 3; k++) {
    const next = derive(at);
    if (next === at) break;
    at = next;
  }
  return at;
}

function derive(m: WsModel): WsModel {
  const mix = m.mixture;
  if (!mix || !isDomainMix(mix)) return m;
  const built = mix.own ? ownLayers(m, mix, mix.own) : null;
  const layers = built?.layers ?? m.layers.map(copyLayer);
  const repeats = m.repeats?.map((g) => ({ ...g, id: twin(g.id), layerIds: g.layerIds.map(twin), ...(g.topRoughness ? { topRoughness: fixed(g.topRoughness) } : {}), ...(g.drift ? { drift: { on: g.drift.on, thickness: fixed(g.drift.thickness), roughness: fixed(g.drift.roughness) } } : {}) }));
  const constraints = [...m.constraints.filter((c) => !isDomainTie(c)), ...domainTies(m.layers, m.repeats, built?.own)];
  const turned = mix.turned?.filter((id) => m.layers.some((l) => l.id === id)); // a removed layer takes its mark along
  const { repeats: _old, ...rest } = mix;
  const moment = mix.moment ?? DOMAIN_MOMENT;
  if (same(mix.layers, layers) && same(mix.repeats, repeats) && same(m.constraints, constraints) && same(mix.own, built?.own) && same(mix.from, built?.from) && same(mix.turned, turned) && mix.moment) return m;
  return { ...m, mixture: { ...rest, layers, moment, ...(built ? { own: built.own, from: built.from } : {}), ...(turned ? { turned } : {}), ...(repeats?.length ? { repeats } : {}) }, constraints };
}

/** Turn the second stack on as a domain of the first (`kept`: the domain the user set aside, with its factor, angle and share). */
export function startDomain(m: WsModel, kept?: WsMixture | null): WsModel {
  const mixture: WsMixture = kept && isDomainMix(kept) ? kept : { layers: [], fraction: { ...DOMAIN_SHARE }, moment: { scale: { ...DOMAIN_MOMENT.scale }, angle: { ...DOMAIN_MOMENT.angle } }, domain: true };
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

export const OWN_ONE_SET = "Own magnetic profile works with one data set only: use Scaled copy to fit several together.";

/** Why a first stack cannot have a domain copy (null when it can). A graded layer would be copied as a flat one: a different stack. */
export function domainProblem(m: WsModel): string | null {
  if (!isDomain(m)) return null;
  if (m.layers.some((l, i) => i > 0 && i < m.layers.length - 1 && l.graded)) return "A graded layer cannot have a magnetic-domain copy: make it a plain layer or turn the second stack off.";
  return m.mixture?.own && m.data.some((d) => !d.off && d.sample !== "S1") ? OWN_ONE_SET : null;
}
